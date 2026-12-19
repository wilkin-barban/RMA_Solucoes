package com.rmasolucoes.app.feature.entries

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.EntryApiException
import com.rmasolucoes.app.core.network.EntryCalculationDto
import com.rmasolucoes.app.core.network.EntryDto
import com.rmasolucoes.app.core.network.EntryErrorMessages
import com.rmasolucoes.app.core.network.EquipmentDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.entries.ClientContext
import com.rmasolucoes.app.data.entries.EntriesMonthData
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.entries.EntryDraft
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.data.entries.EntryListItem
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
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
    data class Failed(val message: String) : PreviewUi
}

data class EntryFormState(
    /** The entry being edited; null while the form is a new visit. */
    val editing: EntryDto? = null,
    val draft: EntryDraft,
    val equipments: List<EquipmentDto> = emptyList(),
    val equipmentsError: String? = null,
    val preview: PreviewUi = PreviewUi.Idle,
    val errorMessage: String? = null,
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
 * (the server still decides: E4), the >12 h confirmation and the delete
 * rules of the web — all against the same endpoints the panel uses.
 */
@HiltViewModel
class EntriesViewModel @Inject constructor(
    private val repository: EntriesRepository,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(EntriesUiState())
    val uiState: StateFlow<EntriesUiState> = _uiState.asStateFlow()

    private var previewJob: Job? = null

    fun load() {
        if (_uiState.value.contexts.isNotEmpty()) {
            refreshMonth()
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            try {
                val contexts = repository.contexts()
                val first = contexts.firstOrNull()
                val contract = first?.contracts?.firstOrNull()
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        contexts = contexts,
                        selectedClientId = first?.client?.id,
                        selectedContractId = contract?.id,
                    )
                }
                if (contract != null && first != null) loadMonth()
            } catch (error: Exception) {
                showLoadError(error)
            }
        }
    }

    fun selectClient(clientId: String) {
        val context = _uiState.value.contexts.firstOrNull { it.client.id == clientId } ?: return
        val contract = context.contracts.firstOrNull() ?: return
        _uiState.update {
            it.copy(selectedClientId = clientId, selectedContractId = contract.id, monthData = null, form = null)
        }
        loadMonth()
    }

    fun selectContract(contractId: String) {
        _uiState.update { it.copy(selectedContractId = contractId, monthData = null, form = null) }
        loadMonth()
    }

    fun shiftMonth(delta: Long) {
        _uiState.update { it.copy(month = EntryFormLogic.shiftMonth(it.month, delta), monthData = null, form = null) }
        loadMonth()
    }

    fun refreshMonth() = loadMonth(refreshing = true)

    private fun loadMonth(refreshing: Boolean = false) {
        val state = _uiState.value
        val context = state.selectedContext ?: return
        val contract = context.contracts.firstOrNull { it.id == state.selectedContractId } ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isRefreshing = refreshing, isLoading = it.monthData == null && !refreshing, errorMessage = null) }
            try {
                val load = repository.loadMonth(contract, context.client.name, state.month)
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        isRefreshing = false,
                        monthData = load.data,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                        actionError = null,
                    )
                }
            } catch (error: Exception) {
                _uiState.update { it.copy(isRefreshing = false) }
                showLoadError(error)
            }
        }
    }

    private suspend fun showLoadError(error: Exception) {
        when {
            error is ApiException && error.httpStatus == 401 -> sessionManager.logout()
            error is EntryApiException && error.httpStatus == 401 -> sessionManager.logout()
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
                            equipmentsError = "Não foi possível carregar os equipamentos deste cliente. " +
                                "Você pode salvar a visita sem equipamento e vincular depois na web.",
                        ),
                    )
                }
            }
        }
        schedulePreview()
    }

    fun cancelForm() {
        previewJob?.cancel()
        _uiState.update { it.copy(form = null, pendingLongVisit = null) }
    }

    fun updateDraft(draft: EntryDraft) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            current.copy(form = form.copy(draft = draft, errorMessage = null))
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
                val message = EntryErrorMessages.forPreview(error.code, error.serverMessage, error.detail, draft.attendance)
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(preview = PreviewUi.Failed(message)))
                }
            } catch (error: NetworkException) {
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(preview = PreviewUi.Failed(error.userMessage)))
                }
            } catch (error: Exception) {
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(preview = PreviewUi.Failed(AuthErrorMessages.UNKNOWN)))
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
            _uiState.update { it.copy(form = form.copy(errorMessage = validation)) }
            return
        }
        val longVisit = EntryFormLogic.longVisitMessage(form.draft, form.editing)
        if (longVisit != null) {
            _uiState.update { it.copy(pendingLongVisit = longVisit) }
            return
        }
        doSave()
    }

    fun confirmLongVisitSave() {
        _uiState.update { it.copy(pendingLongVisit = null) }
        doSave()
    }

    fun dismissLongVisit() {
        _uiState.update { it.copy(pendingLongVisit = null) }
    }

    private fun doSave() {
        val state = _uiState.value
        val form = state.form ?: return
        val monthData = state.monthData ?: return
        val input = EntryFormLogic.toInput(form.draft, monthData.contractId, monthData.fixedMonthly) ?: return
        val wasEditing = form.editing != null
        _uiState.update { it.copy(form = form.copy(isSaving = true, errorMessage = null)) }
        viewModelScope.launch {
            try {
                if (form.editing != null) repository.update(form.editing.id, input) else repository.create(input)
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
                    sessionManager.logout()
                    return@launch
                }
                val message = EntryErrorMessages.forSave(error.code, error.serverMessage, error.detail)
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(isSaving = false, errorMessage = message))
                }
            } catch (error: NetworkException) {
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(isSaving = false, errorMessage = error.userMessage))
                }
            } catch (error: Exception) {
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(isSaving = false, errorMessage = AuthErrorMessages.UNKNOWN))
                }
            }
        }
    }

    // --- Delete & recalculation ----------------------------------------------

    fun requestDelete(item: EntryListItem) {
        if (_uiState.value.readOnlyOffline || _uiState.value.monthClosed) return
        _uiState.update { it.copy(pendingDelete = item, actionError = null) }
    }

    fun dismissDelete() {
        _uiState.update { it.copy(pendingDelete = null) }
    }

    fun confirmDelete() {
        val item = _uiState.value.pendingDelete ?: return
        _uiState.update { it.copy(pendingDelete = null) }
        viewModelScope.launch {
            try {
                repository.delete(item.entry.id)
                _uiState.update {
                    it.copy(notice = "Lançamento de ${EntryFormLogic.formatDateBr(item.entry.date)} excluído.")
                }
                loadMonth()
            } catch (error: EntryApiException) {
                if (error.httpStatus == 401) {
                    sessionManager.logout()
                    return@launch
                }
                _uiState.update { it.copy(actionError = error.userMessage) }
            } catch (error: NetworkException) {
                _uiState.update { it.copy(actionError = error.userMessage) }
            } catch (error: Exception) {
                _uiState.update { it.copy(actionError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun retryCalculation(item: EntryListItem) {
        viewModelScope.launch {
            try {
                val calculation = repository.recalculate(item.entry.id)
                _uiState.update { current ->
                    val data = current.monthData ?: return@update current
                    current.copy(
                        monthData = data.copy(
                            items = data.items.map { row ->
                                if (row.entry.id == item.entry.id) {
                                    EntryListItem(row.entry, calculation.amountCents, null, calculation)
                                } else row
                            },
                        ),
                        actionError = null,
                    )
                }
            } catch (error: EntryApiException) {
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
