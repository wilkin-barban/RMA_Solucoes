package com.rmasolucoes.app.feature.contracts

import androidx.compose.ui.text.input.TextFieldValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ContractAlerts
import com.rmasolucoes.app.core.network.ContractApiException
import com.rmasolucoes.app.core.network.ContractErrorMessages
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.data.clients.ClientsRepository
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.contracts.RateFormLogic
import com.rmasolucoes.app.data.dashboard.DashboardRepository
import com.rmasolucoes.app.data.entries.EntryFormLogic
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import javax.inject.Inject

/** The two sections of the screen: the selected client's contracts, or its equipments. */
enum class ContractsSection { CONTRACTS, EQUIPMENTS }

data class ContractFormState(
    val editingId: String? = null,
    val contractType: String = ContractFormLogic.TYPE_VARIABLE,
    val billingMode: String = ContractFormLogic.MODE_HOURLY,
    val includedVisits: String = "0",
    val retainer: TextFieldValue = TextFieldValue("0,00"),
    val monthlyFee: TextFieldValue = TextFieldValue("0,00"),
    val paymentTermDays: String = "30",
    val errors: ContractFormLogic.ContractFieldErrors = ContractFormLogic.ContractFieldErrors(),
    val alert: AlertContent? = null,
    val isSaving: Boolean = false,
)

data class RateFormState(
    val editingId: String? = null,
    val effectiveFrom: TextFieldValue = TextFieldValue(""),
    val hasEndDate: Boolean = false,
    val effectiveTo: TextFieldValue = TextFieldValue(""),
    val normalStart: TextFieldValue = TextFieldValue("08:00"),
    val normalEnd: TextFieldValue = TextFieldValue("18:00"),
    val extraEnd: TextFieldValue = TextFieldValue("22:00"),
    val normal: TextFieldValue = TextFieldValue(""),
    val extra: TextFieldValue = TextFieldValue(""),
    val special: TextFieldValue = TextFieldValue(""),
    val lunchMinutes: String = "60",
    val dinnerMinutes: String = "60",
    val error: String? = null,
    val alert: AlertContent? = null,
    val isSaving: Boolean = false,
)

data class EquipmentFormState(
    val editingId: String? = null,
    val name: String = "",
    val category: String = "other",
    val clientId: String = "",
    val nameError: String? = null,
    val alert: AlertContent? = null,
    val isSaving: Boolean = false,
)

data class ContractsUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    /** Offline snapshot in use (decision 2A): management is read-only. */
    val cachedAtLabel: String? = null,
    val clients: List<ClientDto> = emptyList(),
    val selectedClientId: String? = null,
    val section: ContractsSection = ContractsSection.CONTRACTS,
    val contracts: List<ContractDto> = emptyList(),
    val ratesByContract: Map<String, List<RateDto>> = emptyMap(),
    val equipments: List<EquipmentListItemDto> = emptyList(),
    val listLoading: Boolean = false,
    val listError: String? = null,
    val contractForm: ContractFormState? = null,
    /** The contract whose vigências are open, when the rates view is showing. */
    val ratesContract: ContractDto? = null,
    val rates: List<RateDto> = emptyList(),
    val rateForm: RateFormState? = null,
    val equipmentForm: EquipmentFormState? = null,
    val pendingTrashContract: ContractDto? = null,
    val isTrashing: Boolean = false,
    val pendingDeleteRate: RateDto? = null,
    val pendingDeleteEquipment: EquipmentListItemDto? = null,
    val isDeleting: Boolean = false,
    /** Refusals of list-level actions (trash/delete) surface here, by the list. */
    val listAlert: AlertContent? = null,
    val notice: String? = null,
) {
    val isWritable: Boolean get() = cachedAtLabel == null
    val selectedClient: ClientDto? get() = clients.firstOrNull { it.id == selectedClientId }
}

/**
 * Contratos, Vigências e Equipamentos (Fase 2, increment 2): the web
 * Parâmetros module's management, against the same endpoints. The
 * assistant is the form itself: picking the contract type shows exactly
 * that modality's fields, and the payload is shaped by
 * [ContractFormLogic] (a fixed contract can never inherit a hidden
 * retainer mode). The server's structural answers — 409 overlap, same
 * start, gap, closed month, the only vigência — are shown as the single
 * house alert with the web's own sentences. After every accepted write
 * the affected lists are re-read and the Dashboard snapshot refreshed,
 * so Clientes, Início and Lançamentos never disagree with the server.
 */
@HiltViewModel
class ContractsViewModel @Inject constructor(
    private val repository: ContractsRepository,
    private val clientsRepository: ClientsRepository,
    private val dashboardRepository: DashboardRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ContractsUiState())
    val uiState: StateFlow<ContractsUiState> = _uiState.asStateFlow()

    init {
        loadClients()
    }

    // ── Loading ──────────────────────────────────────────────────────────

    private fun loadClients() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            try {
                val load = clientsRepository.load()
                val cachedLabel = load.cachedAtEpochMs?.let { cachedLabel(it) }
                val selected = _uiState.value.selectedClientId
                    ?.takeIf { id -> load.clients.any { client -> client.id == id } }
                    ?: load.clients.firstOrNull()?.id
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        clients = load.clients,
                        cachedAtLabel = cachedLabel,
                        selectedClientId = selected,
                    )
                }
                if (selected != null) loadClientData(selected)
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(isLoading = false, errorMessage = messageOf(error))
                }
            }
        }
    }

    fun refresh() {
        loadClients()
    }

    fun selectClient(clientId: String) {
        if (clientId == _uiState.value.selectedClientId) return
        _uiState.update {
            it.copy(
                selectedClientId = clientId,
                contractForm = null,
                ratesContract = null,
                rateForm = null,
                equipmentForm = null,
                listAlert = null,
            )
        }
        loadClientData(clientId)
    }

    fun selectSection(section: ContractsSection) {
        _uiState.update { it.copy(section = section, listAlert = null) }
    }

    private fun loadClientData(clientId: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(listLoading = true, listError = null) }
            try {
                val contracts = repository.contracts(clientId)
                val rates = repository.ratesByContract(contracts.map { contract -> contract.id })
                val equipments = runCatching { repository.equipments(clientId) }
                    .getOrDefault(emptyList())
                if (_uiState.value.selectedClientId != clientId) return@launch
                _uiState.update {
                    it.copy(
                        listLoading = false,
                        contracts = contracts,
                        ratesByContract = rates,
                        equipments = equipments,
                    )
                }
            } catch (error: Exception) {
                if (_uiState.value.selectedClientId != clientId) return@launch
                _uiState.update { it.copy(listLoading = false, listError = messageOf(error)) }
            }
        }
    }

    /** After a write: re-read this client's data and the Dashboard snapshot (best effort). */
    private fun reloadAfterWrite() {
        _uiState.value.selectedClientId?.let { loadClientData(it) }
        viewModelScope.launch {
            runCatching { dashboardRepository.load() }
            runCatching { clientsRepository.load() }
        }
    }

    // ── Contract form ────────────────────────────────────────────────────

    fun openNewContract() {
        _uiState.update { it.copy(contractForm = ContractFormState(), listAlert = null) }
    }

    fun openEditContract(contract: ContractDto) {
        _uiState.update {
            it.copy(
                contractForm = ContractFormState(
                    editingId = contract.id,
                    contractType = contract.contractType,
                    billingMode = contract.billingMode,
                    includedVisits = contract.includedVisits.toString(),
                    retainer = TextFieldValue(ContractFormLogic.centsToMoneyText(contract.retainerFeeCents)),
                    monthlyFee = TextFieldValue(ContractFormLogic.centsToMoneyText(contract.monthlyFeeCents)),
                    paymentTermDays = contract.paymentTermDays.toString(),
                ),
                listAlert = null,
            )
        }
    }

    fun closeContractForm() {
        _uiState.update { it.copy(contractForm = null) }
    }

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
        _uiState.update { state ->
            val form = state.contractForm ?: return@update state
            state.copy(contractForm = transform(form))
        }
    }

    fun saveContract() {
        val state = _uiState.value
        val form = state.contractForm ?: return
        if (form.isSaving) return
        val clientId = state.selectedClientId ?: return
        val creating = form.editingId == null
        val errors = ContractFormLogic.validateContract(
            contractType = form.contractType,
            billingMode = form.billingMode,
            includedVisitsText = form.includedVisits,
            retainerText = form.retainer.text,
            monthlyFeeText = form.monthlyFee.text,
            paymentTermDaysText = form.paymentTermDays,
            creating = creating,
        )
        if (errors.hasErrors) {
            _uiState.update { it.copy(contractForm = form.copy(errors = errors, alert = null)) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(contractForm = form.copy(isSaving = true, alert = null)) }
            try {
                if (creating) {
                    repository.createContract(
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
                } else {
                    repository.updateContract(
                        form.editingId,
                        ContractFormLogic.updateInput(
                            contractType = form.contractType,
                            billingMode = form.billingMode,
                            includedVisitsText = form.includedVisits,
                            retainerText = form.retainer.text,
                            monthlyFeeText = form.monthlyFee.text,
                            paymentTermDaysText = form.paymentTermDays,
                        ),
                    )
                }
                _uiState.update {
                    it.copy(contractForm = null, notice = "Contrato salvo. Cadastre a vigência do contrato para poder lançar visitas cobradas.")
                }
                reloadAfterWrite()
            } catch (error: ContractApiException) {
                showContractFormAlert(ContractAlerts.alert(error.code, error.serverMessage))
            } catch (error: NetworkException) {
                showContractFormAlert(ContractAlerts.offline())
            } catch (error: Exception) {
                showContractFormAlert(ContractAlerts.alert(null, messageOf(error)))
            }
        }
    }

    private fun showContractFormAlert(alert: AlertContent) {
        _uiState.update { state ->
            val form = state.contractForm ?: return@update state
            state.copy(contractForm = form.copy(isSaving = false, alert = alert))
        }
    }

    // ── Contract trash ───────────────────────────────────────────────────

    fun requestTrashContract(contract: ContractDto) {
        _uiState.update { it.copy(pendingTrashContract = contract, listAlert = null) }
    }

    fun cancelTrashContract() {
        _uiState.update { it.copy(pendingTrashContract = null) }
    }

    fun confirmTrashContract() {
        val contract = _uiState.value.pendingTrashContract ?: return
        if (_uiState.value.isTrashing) return
        viewModelScope.launch {
            _uiState.update { it.copy(isTrashing = true) }
            try {
                repository.deleteContract(contract.id)
                _uiState.update {
                    it.copy(
                        pendingTrashContract = null,
                        isTrashing = false,
                        contractForm = null,
                        ratesContract = if (it.ratesContract?.id == contract.id) null else it.ratesContract,
                        notice = "Contrato enviado para a lixeira.",
                    )
                }
                reloadAfterWrite()
            } catch (error: ContractApiException) {
                _uiState.update {
                    it.copy(
                        pendingTrashContract = null,
                        isTrashing = false,
                        listAlert = ContractAlerts.alert(error.code, error.serverMessage),
                    )
                }
            } catch (error: NetworkException) {
                _uiState.update {
                    it.copy(pendingTrashContract = null, isTrashing = false, listAlert = ContractAlerts.offline())
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        pendingTrashContract = null,
                        isTrashing = false,
                        listAlert = ContractAlerts.alert(null, messageOf(error)),
                    )
                }
            }
        }
    }

    // ── Vigências ────────────────────────────────────────────────────────

    fun openRates(contract: ContractDto) {
        _uiState.update { it.copy(ratesContract = contract, rateForm = null, listAlert = null) }
        loadRates(contract.id)
    }

    fun closeRates() {
        _uiState.update { it.copy(ratesContract = null, rateForm = null) }
        _uiState.value.selectedClientId?.let { loadClientData(it) }
    }

    private fun loadRates(contractId: String) {
        viewModelScope.launch {
            try {
                val rates = repository.rates(contractId)
                _uiState.update { state ->
                    if (state.ratesContract?.id != contractId) return@update state
                    state.copy(
                        rates = rates,
                        ratesByContract = state.ratesByContract + (contractId to rates),
                    )
                }
            } catch (error: Exception) {
                _uiState.update { it.copy(listAlert = ContractAlerts.alert(null, messageOf(error))) }
            }
        }
    }

    fun openNewRate() {
        if (_uiState.value.ratesContract == null) return
        val todayBr = EntryFormLogic.formatDateBr(java.time.LocalDate.now().toString())
        _uiState.update {
            it.copy(
                rateForm = RateFormState(
                    effectiveFrom = TextFieldValue(todayBr),
                    // The web's blank draft (blankRate): its usual starting
                    // prices, which the operator overwrites.
                    normal = TextFieldValue("200,00"),
                    extra = TextFieldValue("286,00"),
                    special = TextFieldValue("330,00"),
                ),
                listAlert = null,
            )
        }
    }

    fun openEditRate(rate: RateDto) {
        _uiState.update {
            it.copy(
                rateForm = RateFormState(
                    editingId = rate.id,
                    effectiveFrom = TextFieldValue(EntryFormLogic.formatDateBr(rate.effectiveFrom)),
                    hasEndDate = rate.effectiveTo != null,
                    effectiveTo = TextFieldValue(rate.effectiveTo?.let(EntryFormLogic::formatDateBr) ?: ""),
                    normalStart = TextFieldValue(rate.normalStart),
                    normalEnd = TextFieldValue(rate.normalEnd),
                    extraEnd = TextFieldValue(rate.extraEnd),
                    normal = TextFieldValue(ContractFormLogic.centsToMoneyText(rate.normalRateCents)),
                    extra = TextFieldValue(ContractFormLogic.centsToMoneyText(rate.extraRateCents)),
                    special = TextFieldValue(ContractFormLogic.centsToMoneyText(rate.specialRateCents)),
                    lunchMinutes = rate.lunchMinutes.toString(),
                    dinnerMinutes = rate.dinnerMinutes.toString(),
                ),
                listAlert = null,
            )
        }
    }

    fun closeRateForm() {
        _uiState.update { it.copy(rateForm = null) }
    }

    private fun masked(masked: EntryFormLogic.MaskedText): TextFieldValue =
        TextFieldValue(masked.text, androidx.compose.ui.text.TextRange(masked.cursor))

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
        _uiState.update { state ->
            val form = state.rateForm ?: return@update state
            state.copy(rateForm = transform(form).copy(error = null))
        }
    }

    fun saveRate() {
        val state = _uiState.value
        val form = state.rateForm ?: return
        val contract = state.ratesContract ?: return
        if (form.isSaving) return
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
            _uiState.update { it.copy(rateForm = form.copy(error = invalid, alert = null)) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(rateForm = form.copy(isSaving = true, alert = null)) }
            try {
                if (form.editingId == null) {
                    repository.createRate(
                        contract.id,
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
                } else {
                    repository.updateRate(
                        contract.id,
                        form.editingId,
                        RateFormLogic.updateInput(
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
                }
                _uiState.update { it.copy(rateForm = null, notice = "Vigência salva.") }
                loadRates(contract.id)
                reloadAfterWrite()
            } catch (error: ContractApiException) {
                showRateFormAlert(ContractAlerts.alert(error.code, error.serverMessage))
            } catch (error: NetworkException) {
                showRateFormAlert(ContractAlerts.offline())
            } catch (error: Exception) {
                showRateFormAlert(ContractAlerts.alert(null, messageOf(error)))
            }
        }
    }

    private fun showRateFormAlert(alert: AlertContent) {
        _uiState.update { state ->
            val form = state.rateForm ?: return@update state
            state.copy(rateForm = form.copy(isSaving = false, alert = alert))
        }
    }

    fun requestDeleteRate(rate: RateDto) {
        _uiState.update { it.copy(pendingDeleteRate = rate, listAlert = null) }
    }

    fun cancelDeleteRate() {
        _uiState.update { it.copy(pendingDeleteRate = null) }
    }

    fun confirmDeleteRate() {
        val state = _uiState.value
        val rate = state.pendingDeleteRate ?: return
        val contract = state.ratesContract ?: return
        if (state.isDeleting) return
        viewModelScope.launch {
            _uiState.update { it.copy(isDeleting = true) }
            try {
                repository.deleteRate(contract.id, rate.id)
                _uiState.update {
                    it.copy(pendingDeleteRate = null, isDeleting = false, notice = "Vigência excluída.")
                }
                loadRates(contract.id)
                reloadAfterWrite()
            } catch (error: ContractApiException) {
                _uiState.update {
                    it.copy(
                        pendingDeleteRate = null,
                        isDeleting = false,
                        listAlert = ContractAlerts.alert(error.code, error.serverMessage),
                    )
                }
            } catch (error: NetworkException) {
                _uiState.update {
                    it.copy(pendingDeleteRate = null, isDeleting = false, listAlert = ContractAlerts.offline())
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        pendingDeleteRate = null,
                        isDeleting = false,
                        listAlert = ContractAlerts.alert(null, messageOf(error)),
                    )
                }
            }
        }
    }

    // ── Equipamentos ─────────────────────────────────────────────────────

    fun openNewEquipment() {
        val clientId = _uiState.value.selectedClientId ?: return
        _uiState.update {
            it.copy(equipmentForm = EquipmentFormState(clientId = clientId), listAlert = null)
        }
    }

    fun openEditEquipment(equipment: EquipmentListItemDto) {
        _uiState.update {
            it.copy(
                equipmentForm = EquipmentFormState(
                    editingId = equipment.id,
                    name = equipment.name,
                    category = equipment.category ?: "other",
                    clientId = equipment.clientId,
                ),
                listAlert = null,
            )
        }
    }

    fun closeEquipmentForm() {
        _uiState.update { it.copy(equipmentForm = null) }
    }

    fun onEquipmentNameChange(value: String) {
        updateEquipmentForm { it.copy(name = value, nameError = null) }
    }

    fun onEquipmentCategoryChange(category: String) {
        updateEquipmentForm { it.copy(category = category) }
    }

    fun onEquipmentClientChange(clientId: String) {
        // The duplicated-name refusal is per client: switching the client
        // retires it, like typing retires it from the name field.
        updateEquipmentForm { it.copy(clientId = clientId, nameError = null) }
    }

    private fun updateEquipmentForm(transform: (EquipmentFormState) -> EquipmentFormState) {
        _uiState.update { state ->
            val form = state.equipmentForm ?: return@update state
            state.copy(equipmentForm = transform(form))
        }
    }

    fun saveEquipment() {
        val form = _uiState.value.equipmentForm ?: return
        if (form.isSaving) return
        if (form.name.isBlank()) {
            _uiState.update { it.copy(equipmentForm = form.copy(nameError = "Informe o nome do equipamento.")) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(equipmentForm = form.copy(isSaving = true, alert = null)) }
            try {
                val input = EquipmentInputDto(
                    clientId = form.clientId,
                    name = form.name.trim(),
                    category = form.category,
                )
                if (form.editingId == null) {
                    repository.createEquipment(input)
                } else {
                    repository.updateEquipment(form.editingId, input)
                }
                _uiState.update { it.copy(equipmentForm = null, notice = "Equipamento salvo.") }
                reloadAfterWrite()
            } catch (error: ContractApiException) {
                if (error.code == "equipment_name_duplicated") {
                    // M-A3 residual: a duplicated name is a field problem,
                    // not a form-level refusal — it lands on the name field
                    // itself, in the server sentence, like the web does.
                    showEquipmentNameError(ContractErrorMessages.forError(error.code, error.serverMessage))
                } else {
                    showEquipmentFormAlert(ContractAlerts.alert(error.code, error.serverMessage))
                }
            } catch (error: NetworkException) {
                showEquipmentFormAlert(ContractAlerts.offline())
            } catch (error: Exception) {
                showEquipmentFormAlert(ContractAlerts.alert(null, messageOf(error)))
            }
        }
    }

    private fun showEquipmentNameError(message: String) {
        _uiState.update { state ->
            val form = state.equipmentForm ?: return@update state
            state.copy(equipmentForm = form.copy(isSaving = false, nameError = message))
        }
    }

    private fun showEquipmentFormAlert(alert: AlertContent) {
        _uiState.update { state ->
            val form = state.equipmentForm ?: return@update state
            state.copy(equipmentForm = form.copy(isSaving = false, alert = alert))
        }
    }

    fun requestDeleteEquipment(equipment: EquipmentListItemDto) {
        _uiState.update { it.copy(pendingDeleteEquipment = equipment, listAlert = null) }
    }

    fun cancelDeleteEquipment() {
        _uiState.update { it.copy(pendingDeleteEquipment = null) }
    }

    fun confirmDeleteEquipment() {
        val state = _uiState.value
        val equipment = state.pendingDeleteEquipment ?: return
        if (state.isDeleting) return
        viewModelScope.launch {
            _uiState.update { it.copy(isDeleting = true) }
            try {
                repository.deleteEquipment(equipment.id)
                _uiState.update {
                    it.copy(
                        pendingDeleteEquipment = null,
                        isDeleting = false,
                        equipmentForm = null,
                        notice = "Equipamento excluído.",
                    )
                }
                reloadAfterWrite()
            } catch (error: ContractApiException) {
                _uiState.update {
                    it.copy(
                        pendingDeleteEquipment = null,
                        isDeleting = false,
                        listAlert = ContractAlerts.alert(error.code, error.serverMessage),
                    )
                }
            } catch (error: NetworkException) {
                _uiState.update {
                    it.copy(pendingDeleteEquipment = null, isDeleting = false, listAlert = ContractAlerts.offline())
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        pendingDeleteEquipment = null,
                        isDeleting = false,
                        listAlert = ContractAlerts.alert(null, messageOf(error)),
                    )
                }
            }
        }
    }

    fun dismissNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    fun dismissListAlert() {
        _uiState.update { it.copy(listAlert = null) }
    }

    private fun cachedLabel(epochMs: Long): String =
        DateTimeFormatter.ofPattern("dd/MM 'às' HH:mm")
            .withZone(ZoneId.systemDefault())
            .format(Instant.ofEpochMilli(epochMs))

    private fun messageOf(error: Exception): String =
        error.message?.takeIf { it.isNotBlank() } ?: "Algo não saiu como esperado. Tente novamente."
}
