package com.rmasolucoes.app.feature.wizards

import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.ClientAlerts
import com.rmasolucoes.app.core.network.ClientApiException
import com.rmasolucoes.app.core.network.ContractAlerts
import com.rmasolucoes.app.core.network.ContractApiException
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.clients.ClientFormLogic
import com.rmasolucoes.app.data.clients.ClientsRepository
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.contracts.RateFormLogic
import com.rmasolucoes.app.data.dashboard.DashboardRepository
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.feature.contracts.ContractFormState
import com.rmasolucoes.app.feature.contracts.RateFormState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate
import javax.inject.Inject

data class ClientWizardUiState(
    val step: Int = 1,
    // Step 1 — the client.
    val name: String = "",
    /** The CNPJ as displayed: progressively masked while typing. */
    val cnpj: String = "",
    val nameError: String? = null,
    val cnpjError: String? = null,
    // Steps 2 and 3 — the same form states the Contratos module edits.
    val contractForm: ContractFormState = ContractFormState(),
    val rateForm: RateFormState = defaultRateForm(),
    // What already exists on the server, so a retaken wizard never duplicates.
    val createdClientId: String? = null,
    val createdClientName: String? = null,
    val createdContractId: String? = null,
    val isBusy: Boolean = false,
    val alert: AlertContent? = null,
    val done: Boolean = false,
) {
    companion object {
        /** The web wizard's blank vigência: today's start and its usual prices. */
        fun defaultRateForm(): RateFormState = RateFormState(
            effectiveFrom = TextFieldValue(EntryFormLogic.formatDateBr(LocalDate.now(BrFormat.OPERATOR_ZONE).toString())),
            normal = TextFieldValue("200,00"),
            extra = TextFieldValue("286,00"),
            special = TextFieldValue("330,00"),
        )
    }
}

/**
 * «Novo cliente e contrato» (organization remediation, 21/12/2026): the
 * web Visão geral wizard on the phone — client, contract and first
 * vigência in three steps, created in sequence against the same
 * endpoints, remembering what each step already created so a failure
 * halfway resumes where it stopped instead of duplicating, exactly
 * like the web's «Retomar cadastro». The field rules are the modules'
 * own (ClientFormLogic, ContractFormLogic, RateFormLogic); only the
 * chaining is new, which is why this wizard carries its own model
 * instead of driving the screens' — theirs close their forms on save
 * and select their client from a list, neither of which a chain can
 * reuse without breaking the flows that already work.
 */
@HiltViewModel
class ClientWizardViewModel @Inject constructor(
    private val clientsRepository: ClientsRepository,
    private val contractsRepository: ContractsRepository,
    private val dashboardRepository: DashboardRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ClientWizardUiState())
    val uiState: StateFlow<ClientWizardUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            clientsRepository.revision.drop(1).collect { refreshCreatedClient() }
        }
    }

    private suspend fun refreshCreatedClient() {
        val id = _uiState.value.createdClientId ?: return
        val load = try {
            clientsRepository.load()
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            return
        }
        val current = load.clients.firstOrNull { it.id == id }
        _uiState.update { state ->
            if (state.createdClientId != id) state else state.copy(createdClientName = current?.name)
        }
    }

    // ── Step 1: the client ──────────────────────────────────────────────

    fun onNameChange(name: String) {
        _uiState.update { it.copy(name = name, nameError = null, alert = null) }
    }

    fun onCnpjChange(masked: String) {
        _uiState.update {
            it.copy(cnpj = masked, cnpjError = liveCnpjError(masked), alert = null)
        }
    }

    private fun liveCnpjError(masked: String): String? {
        val normalized = ClientFormLogic.normalizeCnpj(masked)
        return when {
            normalized.isEmpty() -> null
            !ClientFormLogic.isValidCnpj(masked) -> INVALID_CNPJ_MESSAGE
            else -> null
        }
    }

    // ── Step 2: the contract (the Contratos module's own updaters) ─────

    fun onContractTypeChange(contractType: String) {
        updateContractForm { it.copy(contractType = contractType, errors = ContractFormLogic.ContractFieldErrors()) }
    }

    fun onBillingModeChange(billingMode: String) {
        updateContractForm { it.copy(billingMode = billingMode, errors = ContractFormLogic.ContractFieldErrors()) }
    }

    fun onIncludedVisitsChange(value: String) {
        updateContractForm { it.copy(includedVisits = value.filter(Char::isDigit).take(4)) }
    }

    fun onRetainerChange(value: TextFieldValue) {
        updateContractForm {
            it.copy(retainer = ContractFormLogic.maskMoneyWithCursor(value.text, value.selection.end))
        }
    }

    fun onMonthlyFeeChange(value: TextFieldValue) {
        updateContractForm {
            it.copy(monthlyFee = ContractFormLogic.maskMoneyWithCursor(value.text, value.selection.end))
        }
    }

    fun onPaymentTermDaysChange(value: String) {
        updateContractForm { it.copy(paymentTermDays = value.filter(Char::isDigit).take(4)) }
    }

    private fun updateContractForm(transform: (ContractFormState) -> ContractFormState) {
        _uiState.update { it.copy(contractForm = transform(it.contractForm), alert = null) }
    }

    // ── Step 3: the first vigência (idem) ───────────────────────────────

    private fun masked(maskedText: EntryFormLogic.MaskedText): TextFieldValue =
        TextFieldValue(maskedText.text, TextRange(maskedText.cursor))

    fun onRateFromChange(value: TextFieldValue) {
        updateRateForm { it.copy(effectiveFrom = masked(EntryFormLogic.maskDateWithCursor(value.text, value.selection.end))) }
    }

    fun onRateHasEndDateChange(hasEndDate: Boolean) {
        updateRateForm { it.copy(hasEndDate = hasEndDate) }
    }

    fun onRateToChange(value: TextFieldValue) {
        updateRateForm { it.copy(effectiveTo = masked(EntryFormLogic.maskDateWithCursor(value.text, value.selection.end))) }
    }

    fun onRateNormalStartChange(value: TextFieldValue) {
        updateRateForm { it.copy(normalStart = masked(EntryFormLogic.maskTimeWithCursor(value.text, value.selection.end))) }
    }

    fun onRateNormalEndChange(value: TextFieldValue) {
        updateRateForm { it.copy(normalEnd = masked(EntryFormLogic.maskTimeWithCursor(value.text, value.selection.end))) }
    }

    fun onRateExtraEndChange(value: TextFieldValue) {
        updateRateForm { it.copy(extraEnd = masked(EntryFormLogic.maskTimeWithCursor(value.text, value.selection.end))) }
    }

    fun onRateNormalChange(value: TextFieldValue) {
        updateRateForm { it.copy(normal = ContractFormLogic.maskMoneyWithCursor(value.text, value.selection.end)) }
    }

    fun onRateExtraChange(value: TextFieldValue) {
        updateRateForm { it.copy(extra = ContractFormLogic.maskMoneyWithCursor(value.text, value.selection.end)) }
    }

    fun onRateSpecialChange(value: TextFieldValue) {
        updateRateForm { it.copy(special = ContractFormLogic.maskMoneyWithCursor(value.text, value.selection.end)) }
    }

    fun onRateLunchChange(value: String) {
        updateRateForm { it.copy(lunchMinutes = value.filter(Char::isDigit).take(4)) }
    }

    fun onRateDinnerChange(value: String) {
        updateRateForm { it.copy(dinnerMinutes = value.filter(Char::isDigit).take(4)) }
    }

    private fun updateRateForm(transform: (RateFormState) -> RateFormState) {
        _uiState.update { it.copy(rateForm = transform(it.rateForm).copy(error = null), alert = null) }
    }

    // ── Navigation of the chain ─────────────────────────────────────────

    fun back() {
        val state = _uiState.value
        if (state.isBusy || state.step <= 1) return
        _uiState.update { it.copy(step = it.step - 1, alert = null) }
    }

    fun advance() {
        val state = _uiState.value
        if (state.isBusy || state.done) return
        when (state.step) {
            1 -> advanceFromClient()
            2 -> advanceFromContract()
            3 -> finishWithRate()
        }
    }

    private fun advanceFromClient() {
        val state = _uiState.value
        val name = state.name.trim()
        val cnpj = ClientFormLogic.normalizeCnpj(state.cnpj)
        var nameError: String? = null
        var cnpjError: String? = null
        if (name.isEmpty()) nameError = "Informe o nome do cliente."
        if (name.length > 200) nameError = "O nome deve ter no máximo 200 caracteres."
        if (cnpj.isEmpty()) {
            cnpjError = "Informe o CNPJ do cliente."
        } else if (!ClientFormLogic.isValidCnpj(state.cnpj)) {
            cnpjError = INVALID_CNPJ_MESSAGE
        }
        if (nameError != null || cnpjError != null) {
            _uiState.update { it.copy(nameError = nameError, cnpjError = cnpjError, alert = null) }
            return
        }
        if (state.createdClientId != null) {
            _uiState.update { it.copy(step = 2, alert = null) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, alert = null) }
            try {
                // The web wizard's early question, before anything exists.
                clientsRepository.checkCnpj(cnpj)
                val created = clientsRepository.create(name, cnpj)
                _uiState.update {
                    it.copy(
                        isBusy = false,
                        createdClientId = created.id,
                        createdClientName = created.name,
                        step = 2,
                    )
                }
                refreshDashboard()
            } catch (error: ClientApiException) {
                if (error.code == "cnpj_already_used") {
                    _uiState.update {
                        it.copy(
                            isBusy = false,
                            cnpjError = error.serverMessage?.takeIf { message -> message.isNotBlank() }
                                ?: error.userMessage,
                            alert = null,
                        )
                    }
                } else {
                    showAlert(ClientAlerts.alert(error.code, error.serverMessage))
                }
            } catch (error: NetworkException) {
                showAlert(AlertPresentation.fromMessage(error.userMessage))
            } catch (error: Exception) {
                showAlert(AlertPresentation.fromMessage(AuthErrorMessages.UNKNOWN))
            }
        }
    }

    private fun advanceFromContract() {
        val state = _uiState.value
        val clientId = state.createdClientId ?: return
        val form = state.contractForm
        val errors = ContractFormLogic.validateContract(
            contractType = form.contractType,
            billingMode = form.billingMode,
            includedVisitsText = form.includedVisits,
            retainerText = form.retainer.text,
            monthlyFeeText = form.monthlyFee.text,
            paymentTermDaysText = form.paymentTermDays,
            creating = true,
        )
        if (errors.hasErrors) {
            _uiState.update { it.copy(contractForm = form.copy(errors = errors), alert = null) }
            return
        }
        if (state.createdContractId != null) {
            _uiState.update { it.copy(step = 3, alert = null) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, alert = null) }
            try {
                val before = contractsRepository.contracts(clientId).map { it.id }.toSet()
                contractsRepository.createContract(
                    ContractFormLogic.createInput(
                        clientId = clientId,
                        contractType = form.contractType,
                        billingMode = form.billingMode,
                        includedVisitsText = form.includedVisits,
                        retainerText = form.retainer.text,
                        monthlyFeeText = form.monthlyFee.text,
                        paymentTermDaysText = form.paymentTermDays,
                    ),
                )
                // createContract answers no body: the created contract is
                // the one the re-read has and the snapshot did not.
                val createdId = contractsRepository.contracts(clientId)
                    .firstOrNull { it.id !in before }?.id
                _uiState.update {
                    it.copy(isBusy = false, createdContractId = createdId, step = 3)
                }
                refreshDashboard()
            } catch (error: ContractApiException) {
                showAlert(ContractAlerts.alert(error.code, error.serverMessage))
            } catch (error: NetworkException) {
                showAlert(ContractAlerts.offline())
            } catch (error: Exception) {
                showAlert(ContractAlerts.alert(null, null))
            }
        }
    }

    private fun finishWithRate() {
        val state = _uiState.value
        val contractId = state.createdContractId
        if (contractId == null) {
            // The contract exists but its id could not be read back:
            // never guess — say so and let the operator resume.
            showAlert(
                AlertContent(
                    title = "Contrato criado",
                    body = "O contrato foi criado, mas não foi possível relê-lo para " +
                        "cadastrar a vigência. Toque em Concluir para tentar de novo.",
                    detail = null,
                ),
            )
            return
        }
        val form = state.rateForm
        val invalid = RateFormLogic.validateRate(
            effectiveFromBr = form.effectiveFrom.text,
            effectiveToBr = form.effectiveTo.text,
            hasEndDate = form.hasEndDate,
            normalStart = form.normalStart.text,
            normalEnd = form.normalEnd.text,
            extraEnd = form.extraEnd.text,
            normalText = form.normal.text,
            extraText = form.extra.text,
            specialText = form.special.text,
            lunchMinutesText = form.lunchMinutes,
            dinnerMinutesText = form.dinnerMinutes,
        )
        if (invalid != null) {
            _uiState.update { it.copy(rateForm = form.copy(error = invalid), alert = null) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, alert = null) }
            try {
                contractsRepository.createRate(
                    contractId,
                    RateFormLogic.createInput(
                        effectiveFromBr = form.effectiveFrom.text,
                        effectiveToBr = form.effectiveTo.text,
                        hasEndDate = form.hasEndDate,
                        normalStart = form.normalStart.text,
                        normalEnd = form.normalEnd.text,
                        extraEnd = form.extraEnd.text,
                        normalText = form.normal.text,
                        extraText = form.extra.text,
                        specialText = form.special.text,
                        lunchMinutesText = form.lunchMinutes,
                        dinnerMinutesText = form.dinnerMinutes,
                    ),
                )
                _uiState.update { it.copy(isBusy = false, done = true) }
                refreshDashboard()
            } catch (error: ContractApiException) {
                showAlert(ContractAlerts.alert(error.code, error.serverMessage))
            } catch (error: NetworkException) {
                showAlert(ContractAlerts.offline())
            } catch (error: Exception) {
                showAlert(ContractAlerts.alert(null, null))
            }
        }
    }

    private fun showAlert(alert: AlertContent) {
        _uiState.update { it.copy(isBusy = false, alert = alert) }
    }

    private suspend fun refreshDashboard() {
        runCatching { dashboardRepository.load() }
    }

    private companion object {
        /** The web wizard's own sentence for a malformed CNPJ. */
        const val INVALID_CNPJ_MESSAGE =
            "Informe um CNPJ válido: 12 posições com dígitos ou letras " +
                "(ex.: 12.ABC.345/01DE-35) e os 2 dígitos verificadores numéricos corretos."
    }
}
