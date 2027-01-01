package com.rmasolucoes.app.feature.closings

import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.ClosingAlerts
import com.rmasolucoes.app.core.network.ClosingApiException
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PaymentInputDto
import com.rmasolucoes.app.data.closings.ClosingLogic
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.closings.ClosingMonthData
import com.rmasolucoes.app.data.closings.ClosingsRepository
import com.rmasolucoes.app.data.closings.InvoiceDraft
import com.rmasolucoes.app.data.closings.PaymentDraft
import com.rmasolucoes.app.data.closings.PaymentVerification
import com.rmasolucoes.app.data.entries.ClientContext
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class ClosingFormKind { INVOICE, PAYMENT, REOPEN }

data class ClosingFormState(
    val kind: ClosingFormKind,
    val invoiceDraft: InvoiceDraft = InvoiceDraft(),
    val paymentDraft: PaymentDraft = PaymentDraft(),
    /**
     * The two money fields' own values, cursor and all, living in the
     * form state like the contract money fields: a copy remembered
     * inside the composable desynced from Gboard's composition and
     * interleaved the digits. The drafts keep the same texts, for the
     * form logic.
     */
    val invoiceTotalField: TextFieldValue = TextFieldValue(""),
    val paymentAmountField: TextFieldValue = TextFieldValue(""),
    val reopenReason: String = "",
    /** The form's one alert; a save refusal replaces anything before it. */
    val alert: AlertContent? = null,
    val isSaving: Boolean = false,
    /**
     * A payment whose answer never arrived (network failure or 5xx): its
     * exact payload. While set, the form is locked — the web's discipline:
     * never a silent retry, never a second payment; first a fresh server
     * read must say where the attempt landed.
     */
    val uncertainPayment: PaymentInputDto? = null,
    /** The fresh read already ran and the payment is not on the server. */
    val uncertainVerifiedAbsent: Boolean = false,
)

data class ClosingsUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    val contexts: List<ClientContext> = emptyList(),
    val selectedClientId: String? = null,
    val selectedContractId: String? = null,
    val month: String = BrFormat.currentMonthKey(),
    val monthData: ClosingMonthData? = null,
    /** When the visible month is the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    val isRefreshing: Boolean = false,
    val form: ClosingFormState? = null,
    val pendingCreate: Boolean = false,
    /** The forward transition awaiting its confirmation ("SENT" | "BILLED"). */
    val pendingTransitionTo: String? = null,
    val pendingReleaseNewPayment: Boolean = false,
    /** One-shot outcome of the last action, shown once. */
    val notice: String? = null,
    /** A failed action over a loaded month: one panel, never stacked. */
    val actionAlert: AlertContent? = null,
    val isPdfBusy: Boolean = false,
    /** The server's PDF bytes, ready for the screen to write and share once. */
    val pdfToShare: ByteArray? = null,
) {
    /** Offline snapshots are read-only (decision 2A): no write is offered from them. */
    val readOnlyOffline: Boolean get() = cachedAtLabel != null
    val selectedContext: ClientContext? get() = contexts.firstOrNull { it.client.id == selectedClientId }
}

/**
 * Fechamento (Fase 1, increment 5): the month's full cycle on the phone —
 * generate the draft, send it, register the external invoice under the
 * server's rule (below the assessed total it blocks billing and payment;
 * above, it is the official document), bill it, register the validated
 * payment and reopen when the web allows — against the same endpoints the
 * panel uses, with totals always read from the server.
 */
@HiltViewModel
class ClosingsViewModel @Inject constructor(
    private val repository: ClosingsRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ClosingsUiState())
    val uiState: StateFlow<ClosingsUiState> = _uiState.asStateFlow()
    private var monthLoadJob: Job? = null

    fun load() {
        if (_uiState.value.contexts.isNotEmpty()) {
            refreshContexts()
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            try {
                val contexts = repository.contexts()
                val first = contexts.firstOrNull()
                // H3: open on the contract in force for the month, never on
                // an encerrado while a vigente exists.
                val contract = first?.let {
                    ContractFormLogic.defaultContractForMonth(it.contracts, it.ratesByContract, _uiState.value.month)
                }
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        contexts = contexts,
                        selectedClientId = first?.client?.id,
                        selectedContractId = contract?.id,
                    )
                }
                if (pendingDeepLink != null) {
                    consumeDeepLink()
                } else if (contract != null && first != null) {
                    loadMonth()
                }
            } catch (error: Exception) {
                showLoadError(error)
            }
        }
    }


    /**
     * Re-entering with the contexts already in memory (audit H-01): the
     * client list is re-read from the server — the Histórico pattern — so
     * a client created in Clientes during this same session appears in
     * the selector without restarting the app. The current selection is
     * kept while its client and contract still exist; if either vanished,
     * the screen falls back to the first context like a fresh entry. A
     * failed re-read keeps the contexts on screen and refreshes only the
     * month, exactly as re-entry behaved before.
     */
    private fun refreshContexts() {
        viewModelScope.launch {
            val fresh = try {
                repository.contexts()
            } catch (error: Exception) {
                refreshMonth()
                return@launch
            }
            val state = _uiState.value
            val kept = fresh.firstOrNull { it.client.id == state.selectedClientId }
            val fallback = kept ?: fresh.firstOrNull()
            if (fallback == null) {
                _uiState.update {
                    it.copy(
                        contexts = fresh,
                        selectedClientId = null,
                        selectedContractId = null,
                        monthData = null,
                        form = null,
                    )
                }
                return@launch
            }
            val contract = fallback.contracts.firstOrNull { it.id == state.selectedContractId }
                ?: ContractFormLogic.defaultContractForMonth(fallback.contracts, fallback.ratesByContract, state.month)
            val selectionKept = kept != null && contract?.id == state.selectedContractId
            _uiState.update {
                it.copy(
                    contexts = fresh,
                    selectedClientId = fallback.client.id,
                    selectedContractId = contract?.id,
                    monthData = if (selectionKept) it.monthData else null,
                    form = if (selectionKept) it.form else null,
                )
            }
            if (pendingDeepLink != null) {
                consumeDeepLink()
            } else if (selectionKept) {
                refreshMonth()
            } else {
                loadMonth()
            }
        }
    }

    /**
     * A deep link from the notice centre (Fase 1, increment 6): open this
     * contract and month. Stored until the contexts arrive, then applied
     * exactly like the operator had tapped the chips by hand.
     */
    private var pendingDeepLink: Pair<String, String?>? = null

    fun applyDeepLink(contractId: String?, month: String?) {
        if (contractId == null) return
        pendingDeepLink = contractId to month
        if (_uiState.value.contexts.isNotEmpty()) consumeDeepLink()
    }

    private fun consumeDeepLink() {
        val (contractId, month) = pendingDeepLink ?: return
        pendingDeepLink = null
        val state = _uiState.value
        val context = state.contexts.firstOrNull { ctx ->
            ctx.contracts.any { it.id == contractId }
        } ?: return
        _uiState.update {
            it.copy(
                selectedClientId = context.client.id,
                selectedContractId = contractId,
                month = month ?: it.month,
                monthData = null,
                form = null,
            )
        }
        loadMonth()
    }

    fun selectClient(clientId: String) {
        val context = _uiState.value.contexts.firstOrNull { it.client.id == clientId } ?: return
        val contract = ContractFormLogic.defaultContractForMonth(
            context.contracts, context.ratesByContract, _uiState.value.month,
        ) ?: return
        // The client switch lands on the client's default contract, and
        // the month follows that contract (the web's one scope path,
        // PR #170): a default that does not cover the month — a contract
        // that only starts later — pulls the month into its span instead
        // of opening on an empty month with no explanation.
        val month = ContractFormLogic.monthForContract(
            _uiState.value.month, context.ratesByContract[contract.id] ?: emptyList(),
        )
        _uiState.update {
            it.copy(selectedClientId = clientId, selectedContractId = contract.id, month = month, monthData = null, form = null)
        }
        loadMonth()
    }

    fun selectContract(contractId: String) {
        val state = _uiState.value
        // The month follows the contract (the web's rule, PR #170): a
        // contract change reconciles the month into the new contract's
        // vigencia span. Re-selecting the same contract — a refresh —
        // never moves it, and the month the operator steps to afterwards
        // is theirs; a deep link's explicit month never passes through
        // here, so it keeps winning (the History "open month" included).
        val month = if (contractId == state.selectedContractId) {
            state.month
        } else {
            val rates = state.selectedContext?.ratesByContract?.get(contractId) ?: emptyList()
            ContractFormLogic.monthForContract(state.month, rates)
        }
        _uiState.update { it.copy(selectedContractId = contractId, month = month, monthData = null, form = null) }
        loadMonth()
    }

    fun shiftMonth(delta: Long) {
        _uiState.update {
            it.copy(month = EntryFormLogic.shiftMonth(it.month, delta), monthData = null, form = null)
        }
        loadMonth()
    }

    fun refreshMonth() = loadMonth(refreshing = true)

    private fun loadMonth(refreshing: Boolean = false) {
        val state = _uiState.value
        val context = state.selectedContext ?: return
        val contract = context.contracts.firstOrNull { it.id == state.selectedContractId } ?: return
        val requestedClientId = context.client.id
        val requestedContractId = contract.id
        val requestedMonth = state.month
        monthLoadJob?.cancel()
        monthLoadJob = viewModelScope.launch {
            fun stillSelected(): Boolean {
                val current = _uiState.value
                return current.selectedClientId == requestedClientId &&
                    current.selectedContractId == requestedContractId &&
                    current.month == requestedMonth
            }
            _uiState.update {
                if (!stillSelected()) it else it.copy(isRefreshing = refreshing, isLoading = it.monthData == null && !refreshing, errorMessage = null)
            }
            try {
                val load = repository.loadMonth(contract, context.client.name, context.client.cnpj, requestedMonth)
                _uiState.update {
                    if (!stillSelected()) it else it.copy(
                        isLoading = false,
                        isRefreshing = false,
                        monthData = load.data,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                        actionAlert = null,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                if (!stillSelected()) return@launch
                _uiState.update { it.copy(isRefreshing = false) }
                showLoadError(error)
            }
        }
    }

    private suspend fun showLoadError(error: Exception) {
        when {
            // $NOTE
            error is ApiException && error.httpStatus == 401 -> _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.SESSION_ENDED) }
            error is ClosingApiException && error.httpStatus == 401 -> _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.SESSION_ENDED) }
            error is NetworkException -> _uiState.update {
                if (it.monthData == null) it.copy(isLoading = false, errorMessage = error.userMessage)
                else it.copy(isLoading = false)
            }
            error is ClosingApiException -> _uiState.update {
                it.copy(isLoading = false, errorMessage = error.userMessage)
            }
            error is ApiException -> _uiState.update {
                it.copy(isLoading = false, errorMessage = error.userMessage)
            }
            else -> _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.UNKNOWN) }
        }
    }

    // --- Create & transitions --------------------------------------------------

    fun requestCreate() {
        val state = _uiState.value
        if (state.readOnlyOffline || state.monthData?.closing != null) return
        _uiState.update { it.copy(pendingCreate = true) }
    }

    fun dismissCreate() {
        _uiState.update { it.copy(pendingCreate = false) }
    }

    fun confirmCreate() {
        val state = _uiState.value
        val data = state.monthData ?: return
        _uiState.update { it.copy(pendingCreate = false) }
        viewModelScope.launch {
            try {
                repository.create(data.contractId, data.month)
                _uiState.update {
                    it.copy(notice = "Fechamento de ${BrFormat.monthLabel(data.month)} gerado em rascunho.")
                }
                loadMonth()
            } catch (error: Exception) {
                showActionError(error)
            }
        }
    }

    fun requestTransition() {
        val state = _uiState.value
        if (state.readOnlyOffline) return
        val to = ClosingLogic.nextTransitionTo(state.monthData?.closing?.state) ?: return
        _uiState.update { it.copy(pendingTransitionTo = to) }
    }

    fun dismissTransition() {
        _uiState.update { it.copy(pendingTransitionTo = null) }
    }

    fun confirmTransition() {
        val state = _uiState.value
        val data = state.monthData ?: return
        val closing = data.closing ?: return
        val to = state.pendingTransitionTo ?: return
        _uiState.update { it.copy(pendingTransitionTo = null) }
        viewModelScope.launch {
            try {
                repository.transition(closing.id, to)
                _uiState.update {
                    it.copy(
                        notice = when (to) {
                            "SENT" -> "Fechamento enviado para conferência. O total ficou congelado."
                            "BILLED" -> "Fechamento marcado como faturado."
                            else -> "Fechamento atualizado."
                        },
                    )
                }
                loadMonth()
            } catch (error: Exception) {
                showActionError(error)
            }
        }
    }

    // --- Invoice -----------------------------------------------------------------

    fun openInvoiceForm() {
        val state = _uiState.value
        if (state.readOnlyOffline) return
        val data = state.monthData ?: return
        val closing = data.closing ?: return
        if (!ClosingLogic.invoiceEditable(closing.state)) return
        val todayBr = EntryFormLogic.formatDateBr(ClosingLogic.today().toString())
        val draft = InvoiceDraft(
            number = closing.invoiceNumber ?: "",
            totalText = closing.invoiceTotalCents?.let { cents -> ClosingLogic.formatMoneyBr(cents) }
                ?: ClosingLogic.formatMoneyBr(data.totalCents),
            issuedBr = closing.invoiceIssuedAt?.let { date -> EntryFormLogic.formatDateBr(date) }
                ?: todayBr,
            dueBr = closing.dueDate?.let { date -> EntryFormLogic.formatDateBr(date) } ?: "",
        )
        _uiState.update {
            it.copy(
                form = ClosingFormState(
                    kind = ClosingFormKind.INVOICE,
                    invoiceDraft = draft,
                    invoiceTotalField = TextFieldValue(draft.totalText, TextRange(draft.totalText.length)),
                ),
                actionAlert = null,
            )
        }
    }

    fun updateInvoiceDraft(draft: InvoiceDraft) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            current.copy(form = form.copy(invoiceDraft = draft, alert = null))
        }
    }

    /**
     * The invoice total typed: the money mask runs here, in the
     * ViewModel, like the contract money handlers — the field value
     * (text and selection) lives in the form state, so the IME's
     * composition can never desync from a copy remembered inside the
     * composable.
     */
    fun onInvoiceTotalChange(value: TextFieldValue) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            val masked = ContractFormLogic.maskMoneyWithCursor(value.text, value.selection.end)
            current.copy(
                form = form.copy(
                    invoiceDraft = form.invoiceDraft.copy(totalText = masked.text),
                    invoiceTotalField = masked,
                    alert = null,
                ),
            )
        }
    }

    fun saveInvoice() {
        val state = _uiState.value
        val form = state.form ?: return
        val closing = state.monthData?.closing ?: return
        val validation = ClosingLogic.invoiceValidationError(form.invoiceDraft)
        if (validation != null) {
            setFormAlert(AlertPresentation.fromMessage(validation, title = "Confira o formulário"))
            return
        }
        val input = ClosingLogic.invoiceInput(form.invoiceDraft) ?: return
        _uiState.update { it.copy(form = form.copy(isSaving = true, alert = null)) }
        viewModelScope.launch {
            try {
                val result = repository.registerInvoice(closing.id, input)
                _uiState.update {
                    it.copy(
                        form = null,
                        notice = if (result.matchesTotal == true) {
                            "Fatura registrada: o total confere com o total apurado."
                        } else {
                            "Fatura registrada."
                        },
                    )
                }
                loadMonth()
            } catch (error: Exception) {
                showFormError(error)
            }
        }
    }

    // --- Payment -------------------------------------------------------------------

    fun openPaymentForm() {
        val state = _uiState.value
        if (state.readOnlyOffline) return
        val data = state.monthData ?: return
        val closing = data.closing ?: return
        if (!ClosingLogic.canRegisterPayment(closing)) return
        val draft = PaymentDraft(
            amountText = closing.invoiceTotalCents?.let { cents -> ClosingLogic.formatMoneyBr(cents) }
                ?: "",
            payerCnpj = data.clientCnpj?.let { cnpj ->
                com.rmasolucoes.app.core.network.ClosingErrorMessages.formatCnpj(cnpj)
            } ?: "",
            paidBr = EntryFormLogic.formatDateBr(ClosingLogic.today().toString()),
        )
        _uiState.update {
            it.copy(
                form = ClosingFormState(
                    kind = ClosingFormKind.PAYMENT,
                    paymentDraft = draft,
                    paymentAmountField = TextFieldValue(draft.amountText, TextRange(draft.amountText.length)),
                ),
                actionAlert = null,
            )
        }
    }

    fun updatePaymentDraft(draft: PaymentDraft) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            if (form.uncertainPayment != null) return@update current // locked until verified
            current.copy(form = form.copy(paymentDraft = draft, alert = null))
        }
    }

    /**
     * The payment amount typed: the money mask runs here, in the
     * ViewModel, like the contract money handlers — and under the same
     * lock as [updatePaymentDraft] while a payment's fate is uncertain.
     */
    fun onPaymentAmountChange(value: TextFieldValue) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            if (form.uncertainPayment != null) return@update current // locked until verified
            val masked = ContractFormLogic.maskMoneyWithCursor(value.text, value.selection.end)
            current.copy(
                form = form.copy(
                    paymentDraft = form.paymentDraft.copy(amountText = masked.text),
                    paymentAmountField = masked,
                    alert = null,
                ),
            )
        }
    }

    fun savePayment() {
        val state = _uiState.value
        val form = state.form ?: return
        if (form.uncertainPayment != null || form.isSaving) return
        val closing = state.monthData?.closing ?: return
        val validation = ClosingLogic.paymentValidationError(form.paymentDraft, closing)
        if (validation != null) {
            setFormAlert(AlertPresentation.fromMessage(validation, title = "Confira o formulário"))
            return
        }
        val input = ClosingLogic.paymentInput(form.paymentDraft, closing) ?: return
        submitPayment(input)
    }

    private fun submitPayment(input: PaymentInputDto) {
        val state = _uiState.value
        val form = state.form ?: return
        val closing = state.monthData?.closing ?: return
        _uiState.update { it.copy(form = form.copy(isSaving = true, alert = null)) }
        viewModelScope.launch {
            try {
                repository.registerPayment(closing.id, input)
                _uiState.update {
                    it.copy(form = null, notice = "Pagamento registrado. O fechamento está pago.")
                }
                loadMonth()
            } catch (error: NetworkException) {
                markPaymentUncertain(input)
            } catch (error: ClosingApiException) {
                when {
                    // A 401 here means the session ended (audit H-05):
                    // the payment was refused, not left uncertain.
                    error.httpStatus == 401 -> showFormError(error)
                    error.httpStatus >= 500 -> markPaymentUncertain(input)
                    else -> showFormError(error)
                }
            } catch (error: ApiException) {
                when {
                    // A 401 here means the session ended (audit H-05):
                    // the payment was refused, not left uncertain.
                    error.httpStatus == 401 -> showFormError(error)
                    error.httpStatus >= 500 -> markPaymentUncertain(input)
                    else -> showFormError(error)
                }
            } catch (error: Exception) {
                showFormError(error)
            }
        }
    }

    /** The answer never arrived: lock the form; nothing is retried on its own. */
    private fun markPaymentUncertain(input: PaymentInputDto) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            current.copy(
                form = form.copy(
                    isSaving = false,
                    uncertainPayment = input,
                    uncertainVerifiedAbsent = false,
                    alert = AlertContent(
                        title = "Resultado incerto",
                        body = "A resposta do servidor não chegou. Não registre outro pagamento: " +
                            "verifique a situação no servidor primeiro.",
                        detail = "O pagamento pode ter sido registrado mesmo sem a resposta chegar. " +
                            "A verificação lê o fechamento de novo e compara referência, valor e pagador.",
                    ),
                ),
            )
        }
    }

    fun verifyUncertainPayment() {
        val state = _uiState.value
        val form = state.form ?: return
        val input = form.uncertainPayment ?: return
        val closing = state.monthData?.closing ?: return
        _uiState.update { it.copy(form = form.copy(isSaving = true)) }
        viewModelScope.launch {
            try {
                val fresh = repository.detail(closing.id)
                when (val result = ClosingLogic.verifyPayment(fresh, input)) {
                    is PaymentVerification.Confirmed -> {
                        _uiState.update {
                            it.copy(
                                form = null,
                                notice = "Pagamento confirmado no servidor: ${result.payment.pixReference ?: ""} · " +
                                    "${result.payment.amountCents?.let { cents -> BrFormat.brl(cents) } ?: ""}. " +
                                    "O fechamento está pago.",
                            )
                        }
                        loadMonth()
                    }
                    is PaymentVerification.Conflict -> {
                        _uiState.update { current ->
                            val currentForm = current.form ?: return@update current
                            current.copy(
                                form = currentForm.copy(
                                    isSaving = false,
                                    alert = AlertContent(
                                        title = "Referência em conflito",
                                        body = "A referência PIX já consta no servidor com outros dados. " +
                                            "Confira o comprovante e o histórico; nada mais foi registrado.",
                                        detail = "Pagamento no servidor: ${result.payment.amountCents?.let { BrFormat.brl(it) } ?: "—"} · " +
                                            "pagador ${result.payment.payerCnpj ?: "—"} · ${ClosingLogic.dateTimeLabel(result.payment.paidAt)}.",
                                    ),
                                ),
                            )
                        }
                    }
                    PaymentVerification.Absent -> {
                        _uiState.update { current ->
                            val currentForm = current.form ?: return@update current
                            current.copy(
                                form = currentForm.copy(
                                    isSaving = false,
                                    uncertainVerifiedAbsent = true,
                                    alert = AlertContent(
                                        title = "Pagamento não encontrado",
                                        body = "A leitura nova do servidor não traz este pagamento e o fechamento " +
                                            "continua faturado. A tentativa pode ainda estar em curso: reenvie " +
                                            "exatamente o mesmo pagamento ou libere um novo registro.",
                                    ),
                                ),
                            )
                        }
                    }
                }
            } catch (error: NetworkException) {
                _uiState.update { current ->
                    val formNow = current.form ?: return@update current
                    current.copy(
                        form = formNow.copy(
                            isSaving = false,
                            alert = AlertPresentation.fromMessage(error.userMessage),
                        ),
                    )
                }
            } catch (error: Exception) {
                showFormError(error)
            }
        }
    }

    /** Resends exactly the same payload — only after the fresh read found nothing. */
    fun resendSamePayment() {
        val form = _uiState.value.form ?: return
        val input = form.uncertainPayment ?: return
        if (!form.uncertainVerifiedAbsent) return
        submitPayment(input)
    }

    fun requestReleaseNewPayment() {
        _uiState.update { it.copy(pendingReleaseNewPayment = true) }
    }

    fun dismissReleaseNewPayment() {
        _uiState.update { it.copy(pendingReleaseNewPayment = false) }
    }

    fun confirmReleaseNewPayment() {
        _uiState.update { current ->
            val form = current.form ?: return@update current.copy(pendingReleaseNewPayment = false)
            current.copy(
                pendingReleaseNewPayment = false,
                form = form.copy(uncertainPayment = null, uncertainVerifiedAbsent = false, alert = null),
                notice = "Novo registro liberado: o pagamento anterior não foi encontrado no servidor. " +
                    "Confira os dados — se o comprovante for outro, atualize a referência PIX.",
            )
        }
    }

    // --- Reopen ----------------------------------------------------------------------

    fun openReopenForm() {
        val state = _uiState.value
        if (state.readOnlyOffline) return
        val closing = state.monthData?.closing ?: return
        if (!ClosingLogic.canReopen(closing.state)) return
        _uiState.update {
            it.copy(form = ClosingFormState(kind = ClosingFormKind.REOPEN), actionAlert = null)
        }
    }

    fun updateReopenReason(reason: String) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            current.copy(form = form.copy(reopenReason = reason, alert = null))
        }
    }

    fun saveReopen() {
        val state = _uiState.value
        val form = state.form ?: return
        val closing = state.monthData?.closing ?: return
        val reason = form.reopenReason.trim()
        if (reason.isEmpty()) {
            setFormAlert(
                AlertPresentation.fromMessage(
                    "Informe o motivo da reabertura: ele fica registrado no histórico do fechamento.",
                    title = "Motivo obrigatório",
                ),
            )
            return
        }
        _uiState.update { it.copy(form = form.copy(isSaving = true, alert = null)) }
        viewModelScope.launch {
            try {
                repository.reopen(closing.id, reason)
                _uiState.update {
                    it.copy(form = null, notice = "Fechamento reaberto. O mês voltou a rascunho e o total volta a acompanhar os lançamentos.")
                }
                loadMonth()
            } catch (error: Exception) {
                showFormError(error)
            }
        }
    }

    // --- PDF ---------------------------------------------------------------------------

    fun downloadPdf() {
        val state = _uiState.value
        val closing = state.monthData?.closing ?: return
        if (state.isPdfBusy) return
        _uiState.update { it.copy(isPdfBusy = true) }
        viewModelScope.launch {
            try {
                val bytes = repository.pdfBytes(closing.id)
                _uiState.update { it.copy(isPdfBusy = false, pdfToShare = bytes) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isPdfBusy = false) }
                showActionError(error)
            }
        }
    }

    fun reportPdfShareFailure() {
        _uiState.update {
            it.copy(
                actionAlert = AlertPresentation.fromMessage(
                    "Não foi possível salvar ou compartilhar o PDF do fechamento.",
                    title = "Não foi possível compartilhar o PDF",
                ),
            )
        }
    }

    fun consumePdf() {
        _uiState.update { it.copy(pdfToShare = null) }
    }

    // --- Shared outcomes -----------------------------------------------------------------

    fun cancelForm() {
        _uiState.update { it.copy(form = null) }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    fun dismissActionAlert() {
        _uiState.update { it.copy(actionAlert = null) }
    }

    private fun setFormAlert(alert: AlertContent) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            current.copy(form = form.copy(alert = alert))
        }
    }

    private suspend fun showFormError(error: Exception) {
        when {
            // $NOTE
            error is ClosingApiException && error.httpStatus == 401 -> _uiState.update { current ->
                val form = current.form ?: return@update current
                current.copy(form = form.copy(isSaving = false, alert = AlertPresentation.fromMessage(AuthErrorMessages.SESSION_ENDED)))
            }
            error is ApiException && error.httpStatus == 401 -> _uiState.update { current ->
                val form = current.form ?: return@update current
                current.copy(form = form.copy(isSaving = false, alert = AlertPresentation.fromMessage(AuthErrorMessages.SESSION_ENDED)))
            }
            error is ClosingApiException -> _uiState.update { current ->
                val form = current.form ?: return@update current
                current.copy(form = form.copy(isSaving = false, alert = ClosingAlerts.alert(error)))
            }
            error is NetworkException -> _uiState.update { current ->
                val form = current.form ?: return@update current
                current.copy(
                    form = form.copy(
                        isSaving = false,
                        alert = AlertPresentation.fromMessage(error.userMessage),
                    ),
                )
            }
            error is ApiException -> _uiState.update { current ->
                val form = current.form ?: return@update current
                current.copy(
                    form = form.copy(
                        isSaving = false,
                        alert = AlertPresentation.fromMessage(error.userMessage),
                    ),
                )
            }
            else -> _uiState.update { current ->
                val form = current.form ?: return@update current
                current.copy(
                    form = form.copy(
                        isSaving = false,
                        alert = AlertPresentation.fromMessage(AuthErrorMessages.UNKNOWN),
                    ),
                )
            }
        }
    }

    private suspend fun showActionError(error: Exception) {
        when {
            error is ClosingApiException && error.httpStatus == 401 -> _uiState.update {
                it.copy(actionAlert = AlertPresentation.fromMessage(AuthErrorMessages.SESSION_ENDED))
            }
            error is ApiException && error.httpStatus == 401 -> _uiState.update {
                it.copy(actionAlert = AlertPresentation.fromMessage(AuthErrorMessages.SESSION_ENDED))
            }
            error is ClosingApiException -> _uiState.update {
                it.copy(actionAlert = ClosingAlerts.alert(error))
            }
            error is NetworkException -> _uiState.update {
                it.copy(actionAlert = AlertPresentation.fromMessage(error.userMessage))
            }
            error is ApiException -> _uiState.update {
                it.copy(actionAlert = AlertPresentation.fromMessage(error.userMessage))
            }
            else -> _uiState.update {
                it.copy(actionAlert = AlertPresentation.fromMessage(AuthErrorMessages.UNKNOWN))
            }
        }
    }
}
