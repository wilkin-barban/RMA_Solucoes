package com.rmasolucoes.app.feature.entries

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.EntryAlerts
import com.rmasolucoes.app.core.network.EntryApiException
import com.rmasolucoes.app.core.network.EntryCalculationDto
import com.rmasolucoes.app.core.network.EntryDto
import com.rmasolucoes.app.core.network.EquipmentDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.entries.ClientContext
import com.rmasolucoes.app.data.entries.EntriesMonthData
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.entries.EntryDraft
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.data.entries.EntryListItem
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The form's live preview: the server's calculation, or why it refused. */
sealed interface PreviewUi {
    data object Idle : PreviewUi
    data object Loading : PreviewUi
    data class Ready(val calculation: EntryCalculationDto) : PreviewUi
    data class Failed(val alert: AlertContent) : PreviewUi
}

data class EntryFormState(
    /** The entry being edited; null while the form is a new visit. */
    val editing: EntryDto? = null,
    val draft: EntryDraft,
    val equipments: List<EquipmentDto> = emptyList(),
    val equipmentsError: AlertContent? = null,
    val preview: PreviewUi = PreviewUi.Idle,
    /** The save/validation alert of the form; replaces the preview's when both exist. */
    val alert: AlertContent? = null,
    val isSaving: Boolean = false,
)

data class EntriesUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    val contexts: List<ClientContext> = emptyList(),
    val selectedClientId: String? = null,
    val selectedContractId: String? = null,
    val month: String = BrFormat.currentMonthKey(),
    val monthData: EntriesMonthData? = null,
    /** When the visible month is the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    val isRefreshing: Boolean = false,
    val form: EntryFormState? = null,
    val pendingDelete: EntryListItem? = null,
    val pendingLongVisit: String? = null,
    val pendingFutureVisit: String? = null,
    /** One-shot outcome of the last action ("Lançamento salvo."), shown once. */
    val notice: String? = null,
    /** A failed action over a loaded list (delete, recalculation): one panel, never stacked. */
    val actionError: String? = null,
) {
    /** Offline snapshots are read-only (decision 2A): no write is offered from them. */
    val readOnlyOffline: Boolean get() = cachedAtLabel != null
    val selectedContext: ClientContext? get() = contexts.firstOrNull { it.client.id == selectedClientId }
    val monthClosed: Boolean get() = monthData?.monthClosed == true
}

/**
 * Lançamentos (Fase 1, increment 3): the month's visits of one contract,
 * each row's amount read from the server's own calculation, the live server
 * preview while the form is edited, the vigência gate anticipated in the UI
 * (the server still decides: E4), the >12 h confirmation, the
 * future-date confirmation and the delete rules of the web — all
 * against the same endpoints the panel uses.
 */
@HiltViewModel
class EntriesViewModel @Inject constructor(
    private val repository: EntriesRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(EntriesUiState())
    val uiState: StateFlow<EntriesUiState> = _uiState.asStateFlow()

    private var previewJob: Job? = null
    private var monthLoadJob: Job? = null

    private fun stillSelected(clientId: String?, contractId: String?, month: String): Boolean {
        val state = _uiState.value
        return state.selectedClientId == clientId && state.selectedContractId == contractId && state.month == month
    }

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
                pendingDelete = null,
                pendingLongVisit = null,
                pendingFutureVisit = null,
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
            it.copy(selectedClientId = clientId, selectedContractId = contract.id, month = month, monthData = null, form = null, pendingDelete = null, pendingLongVisit = null, pendingFutureVisit = null)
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
        // here, so it keeps winning.
        val month = if (contractId == state.selectedContractId) {
            state.month
        } else {
            val rates = state.selectedContext?.ratesByContract?.get(contractId) ?: emptyList()
            ContractFormLogic.monthForContract(state.month, rates)
        }
        _uiState.update { it.copy(selectedContractId = contractId, month = month, monthData = null, form = null, pendingDelete = null, pendingLongVisit = null, pendingFutureVisit = null) }
        loadMonth()
    }

    fun shiftMonth(delta: Long) {
        _uiState.update { it.copy(month = EntryFormLogic.shiftMonth(it.month, delta), monthData = null, form = null, pendingDelete = null, pendingLongVisit = null, pendingFutureVisit = null) }
        loadMonth()
    }

    fun refreshMonth() = loadMonth(refreshing = true)

    private fun loadMonth(refreshing: Boolean = false) {
        val state = _uiState.value
        val context = state.selectedContext ?: return
        val contract = context.contracts.firstOrNull { it.id == state.selectedContractId } ?: return
        val clientId = state.selectedClientId
        val contractId = contract.id
        val month = state.month
        monthLoadJob?.cancel()
        monthLoadJob = viewModelScope.launch {
            if (!stillSelected(clientId, contractId, month)) return@launch
            _uiState.update { it.copy(isRefreshing = refreshing, isLoading = it.monthData == null && !refreshing, errorMessage = null) }
            try {
                val load = repository.loadMonth(contract, context.client.name, month)
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        isRefreshing = false,
                        monthData = load.data,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                        actionError = null,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { it.copy(isRefreshing = false) }
                showLoadError(error)
            }
        }
    }

    private suspend fun showLoadError(error: Exception) {
        when {
            // $NOTE
            error is ApiException && error.httpStatus == 401 -> _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.SESSION_ENDED) }
            error is EntryApiException && error.httpStatus == 401 -> _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.SESSION_ENDED) }
            error is NetworkException -> _uiState.update {
                if (it.monthData == null) it.copy(isLoading = false, errorMessage = error.userMessage)
                else it.copy(isLoading = false)
            }
            error is EntryApiException -> _uiState.update { it.copy(isLoading = false, errorMessage = error.userMessage) }
            error is ApiException -> _uiState.update { it.copy(isLoading = false, errorMessage = error.userMessage) }
            else -> _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.UNKNOWN) }
        }
    }

    // --- Form ---------------------------------------------------------------

    fun startNew() {
        val state = _uiState.value
        if (state.readOnlyOffline || state.monthClosed) return
        val monthData = state.monthData ?: return
        openForm(editing = null, draft = EntryFormLogic.blankDraft(state.month), monthData = monthData)
    }

    fun startEdit(item: EntryListItem) {
        val state = _uiState.value
        if (state.readOnlyOffline || state.monthClosed) return
        val monthData = state.monthData ?: return
        openForm(editing = item.entry, draft = EntryFormLogic.draftFrom(item.entry), monthData = monthData)
    }

    private fun openForm(editing: EntryDto?, draft: EntryDraft, monthData: EntriesMonthData) {
        _uiState.update { it.copy(form = EntryFormState(editing = editing, draft = draft), actionError = null) }
        viewModelScope.launch {
            try {
                val equipments = repository.equipments(monthData.clientId)
                _uiState.update { current ->
                    val form = current.form ?: return@update current
                    current.copy(form = form.copy(equipments = equipments))
                }
            } catch (error: Exception) {
                _uiState.update { current ->
                    val form = current.form ?: return@update current
                    current.copy(
                        form = form.copy(
                            equipmentsError = AlertContent(
                                title = "Equipamentos não carregados",
                                body = "Não foi possível carregar os equipamentos deste cliente.",
                                detail = "Você pode salvar a visita sem equipamento e vincular depois, editando a visita.",
                            ),
                        ),
                    )
                }
            }
        }
        schedulePreview()
    }

    fun cancelForm() {
        previewJob?.cancel()
        _uiState.update { it.copy(form = null, pendingLongVisit = null, pendingFutureVisit = null) }
    }

    fun updateDraft(draft: EntryDraft) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            current.copy(form = form.copy(draft = draft, alert = null))
        }
        schedulePreview()
    }

    private fun schedulePreview() {
        previewJob?.cancel()
        val form = _uiState.value.form ?: return
        val monthData = _uiState.value.monthData ?: return
        val draft = form.draft
        // An absence is always zero: its preview is local, like on the web.
        if (draft.attendance == "ABSENCE") {
            _uiState.update { current ->
                val currentForm = current.form ?: return@update current
                current.copy(form = currentForm.copy(preview = PreviewUi.Ready(EntryFormLogic.absencePreview())))
            }
            return
        }
        val input = EntryFormLogic.toInput(draft, monthData.contractId, monthData.fixedMonthly)
        if (input == null) {
            _uiState.update { current ->
                val currentForm = current.form ?: return@update current
                current.copy(form = currentForm.copy(preview = PreviewUi.Idle))
            }
            return
        }
        _uiState.update { current ->
            val currentForm = current.form ?: return@update current
            current.copy(form = currentForm.copy(preview = PreviewUi.Loading))
        }
        previewJob = viewModelScope.launch {
            delay(300)
            try {
                val calculation = repository.preview(input)
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(preview = PreviewUi.Ready(calculation)))
                }
            } catch (error: EntryApiException) {
                val alert = EntryAlerts.previewAlert(error.code, error.serverMessage, error.detail, draft.attendance)
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(preview = PreviewUi.Failed(alert)))
                }
            } catch (error: NetworkException) {
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(preview = PreviewUi.Failed(AlertPresentation.fromMessage(error.userMessage))))
                }
            } catch (error: Exception) {
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(preview = PreviewUi.Failed(AlertPresentation.fromMessage(AuthErrorMessages.UNKNOWN))))
                }
            }
        }
    }

    // --- Save ---------------------------------------------------------------

    fun requestSave() {
        val state = _uiState.value
        val form = state.form ?: return
        if (state.readOnlyOffline || state.monthClosed) return
        val validation = EntryFormLogic.validationError(form.draft, state.monthData?.fixedMonthly == true)
        if (validation != null) {
            _uiState.update { it.copy(form = form.copy(alert = AlertPresentation.fromMessage(validation, title = "Confira o formulário"))) }
            return
        }
        val longVisit = EntryFormLogic.longVisitMessage(form.draft, form.editing)
        if (longVisit != null) {
            _uiState.update { it.copy(pendingLongVisit = longVisit) }
            return
        }
        askFutureVisitOrSave()
    }

    fun confirmLongVisitSave() {
        _uiState.update { it.copy(pendingLongVisit = null) }
        askFutureVisitOrSave()
    }

    fun dismissLongVisit() {
        _uiState.update { it.copy(pendingLongVisit = null) }
    }

    /**
     * The future-date gate (auditoria 2026-12, B5), chained after the
     * long-visit one in the web's order: a visit dated after today is
     * confirmed by name before anything is sent, and cancelling sends
     * nothing. The API is untouched — it keeps accepting the date.
     */
    private fun askFutureVisitOrSave() {
        val form = _uiState.value.form ?: return
        val futureVisit = EntryFormLogic.futureVisitMessage(form.draft, form.editing)
        if (futureVisit != null) {
            _uiState.update { it.copy(pendingFutureVisit = futureVisit) }
            return
        }
        doSave()
    }

    fun confirmFutureVisitSave() {
        _uiState.update { it.copy(pendingFutureVisit = null) }
        doSave()
    }

    fun dismissFutureVisit() {
        _uiState.update { it.copy(pendingFutureVisit = null) }
    }

    private fun doSave() {
        val state = _uiState.value
        val form = state.form ?: return
        val monthData = state.monthData ?: return
        val input = EntryFormLogic.toInput(form.draft, monthData.contractId, monthData.fixedMonthly) ?: return
        val wasEditing = form.editing != null
        val clientId = state.selectedClientId
        val contractId = state.selectedContractId
        val month = state.month
        _uiState.update { it.copy(form = form.copy(isSaving = true, alert = null)) }
        viewModelScope.launch {
            try {
                if (form.editing != null) repository.update(form.editing.id, input) else repository.create(input)
                if (!stillSelected(clientId, contractId, month)) return@launch
                val savedDate = EntryFormLogic.formatDateBr(input.date)
                _uiState.update {
                    it.copy(
                        form = null,
                        notice = if (wasEditing) "Lançamento de $savedDate atualizado." else "Lançamento de $savedDate salvo.",
                    )
                }
                loadMonth()
            } catch (error: EntryApiException) {
                if (error.httpStatus == 401) {
                    // Session over (audit H-05): the gate reacts on its own.
                    return@launch
                }
                if (!stillSelected(clientId, contractId, month)) return@launch
                val alert = EntryAlerts.saveAlert(error.code, error.serverMessage, error.detail)
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(isSaving = false, alert = alert))
                }
            } catch (error: NetworkException) {
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(isSaving = false, alert = AlertPresentation.fromMessage(error.userMessage)))
                }
            } catch (error: Exception) {
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(isSaving = false, alert = AlertPresentation.fromMessage(AuthErrorMessages.UNKNOWN)))
                }
            }
        }
    }

    // --- Delete & recalculation ----------------------------------------------

    fun requestDelete(item: EntryListItem) {
        val state = _uiState.value
        if (state.readOnlyOffline || state.monthClosed) return
        if (state.monthData?.items?.none { it.entry.id == item.entry.id } != false) return
        _uiState.update { it.copy(pendingDelete = item, actionError = null) }
    }

    fun dismissDelete() {
        _uiState.update { it.copy(pendingDelete = null) }
    }

    fun confirmDelete() {
        val state = _uiState.value
        val item = state.pendingDelete ?: return
        val clientId = state.selectedClientId
        val contractId = state.selectedContractId
        val month = state.month
        if (state.monthData?.items?.none { it.entry.id == item.entry.id } != false) {
            _uiState.update { it.copy(pendingDelete = null) }
            return
        }
        _uiState.update { it.copy(pendingDelete = null) }
        viewModelScope.launch {
            try {
                repository.delete(item.entry.id)
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update {
                    it.copy(notice = "Lançamento de ${EntryFormLogic.formatDateBr(item.entry.date)} excluído.")
                }
                loadMonth()
            } catch (error: EntryApiException) {
                if (error.httpStatus == 401) {
                    // Session over (audit H-05): the gate reacts on its own.
                    return@launch
                }
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { it.copy(actionError = error.userMessage) }
            } catch (error: NetworkException) {
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { it.copy(actionError = error.userMessage) }
            } catch (error: Exception) {
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { it.copy(actionError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun retryCalculation(item: EntryListItem) {
        val state = _uiState.value
        val data = state.monthData ?: return
        if (data.items.none { it.entry.id == item.entry.id }) return
        val clientId = state.selectedClientId
        val contractId = state.selectedContractId
        val month = state.month
        viewModelScope.launch {
            try {
                val calculation = repository.recalculate(item.entry.id)
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { current ->
                    val data = current.monthData ?: return@update current
                    current.copy(
                        monthData = data.copy(
                            items = data.items.map { row ->
                                if (row.entry.id == item.entry.id) {
                                    row.copy(amountCents = calculation.amountCents, calcError = null, calculation = calculation)
                                } else row
                            },
                        ),
                        actionError = null,
                    )
                }
            } catch (error: EntryApiException) {
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { current ->
                    val data = current.monthData ?: return@update current
                    current.copy(
                        monthData = data.copy(
                            items = data.items.map { row ->
                                if (row.entry.id == item.entry.id) row.copy(calcError = error.userMessage) else row
                            },
                        ),
                    )
                }
            } catch (error: Exception) {
                if (!stillSelected(clientId, contractId, month)) return@launch
                _uiState.update { it.copy(actionError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    fun dismissActionError() {
        _uiState.update { it.copy(actionError = null) }
    }
}
