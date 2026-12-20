package com.rmasolucoes.app.feature.parametros

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.GuideApiException
import com.rmasolucoes.app.core.network.GuideGateway
import com.rmasolucoes.app.core.network.HolidayApiException
import com.rmasolucoes.app.core.network.HolidayCreateDto
import com.rmasolucoes.app.core.network.HolidayDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.data.holidays.HolidayLogic
import com.rmasolucoes.app.data.holidays.HolidaysRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The holiday form: creating (editingDate null) or editing one date's name/scope. */
data class HolidayFormState(
    /** The date being edited (ISO); null while creating. The date itself never changes. */
    val editingDate: String? = null,
    /** The create form's date, masked dd/mm/aaaa like every date field in the app. */
    val dateText: String = "",
    val name: String = "",
    /** national | state | municipal */
    val scope: String = "national",
    /** The revision read with the row; the save echoes it (version control). */
    val version: Int = 0,
    val fieldError: String? = null,
    val alert: AlertContent? = null,
    val isSaving: Boolean = false,
)

data class ParametrosUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    val holidays: List<HolidayDto> = emptyList(),
    /** When the visible list is the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    /** The year filter of the list; null shows every year. */
    val yearFilter: Int? = null,
    val form: HolidayFormState? = null,
    /** The holiday whose definitive delete waits for confirmation. */
    val pendingDelete: HolidayDto? = null,
    val isSaving: Boolean = false,
    /** One-shot outcome of the last action, shown once. */
    val notice: String? = null,
    /** A failed action over the loaded screen: one panel, never stacked. */
    val actionError: AlertContent? = null,
    val isDownloadingGuide: Boolean = false,
    /** The downloaded guide PDF, waiting for the screen to hand it to the share sheet. */
    val guidePdf: ByteArray? = null,
    val guideError: String? = null,
) {
    val visibleHolidays: List<HolidayDto> get() = HolidayLogic.filterByYear(holidays, yearFilter)
    val years: List<Int> get() = HolidayLogic.years(holidays)

    /** A list read from the offline snapshot is read-only, like the rest of the app. */
    val isWritable: Boolean get() = cachedAtLabel == null
}

/**
 * Parâmetros (Fase 2, increment 5): the web panel's global holiday
 * calendar on the phone — every date with its scope and its active
 * state, create (an upsert on the date, announced beforehand), edit of
 * name and scope with the date immutable, the enabled toggle and the
 * definitive delete. Edits and toggles echo the revision that was read:
 * when another operator changed the row first, the server refuses with
 * `holiday_version_conflict`, nothing is overwritten, and the list is
 * re-read so the operator reviews the current values, exactly like the
 * web panel. The screen also carries the guide PDF download (increment
 * 6's optional documental extra): the same file the web's Suporte
 * serves, read-only.
 */
@HiltViewModel
class ParametrosViewModel @Inject constructor(
    private val repository: HolidaysRepository,
    private val guideGateway: GuideGateway,
    private val sessionManager: com.rmasolucoes.app.data.session.SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ParametrosUiState())
    val uiState: StateFlow<ParametrosUiState> = _uiState.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.holidays.isEmpty(), errorMessage = null) }
            try {
                val load = repository.load()
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        holidays = load.holidays,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                    )
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(isLoading = false, errorMessage = messageOf(error))
                }
            }
        }
    }

    fun setYearFilter(year: Int?) {
        _uiState.update { it.copy(yearFilter = year) }
    }

    fun openCreate() {
        if (!_uiState.value.isWritable) return
        _uiState.update { it.copy(form = HolidayFormState(), notice = null, actionError = null) }
    }

    fun openEdit(holiday: HolidayDto) {
        if (!_uiState.value.isWritable) return
        _uiState.update {
            it.copy(
                form = HolidayFormState(
                    editingDate = holiday.date,
                    name = holiday.name,
                    scope = holiday.scope,
                    version = holiday.version,
                ),
                notice = null,
                actionError = null,
            )
        }
    }

    fun updateForm(dateText: String? = null, name: String? = null, scope: String? = null) {
        _uiState.update { state ->
            val form = state.form ?: return@update state
            state.copy(
                form = form.copy(
                    dateText = dateText ?: form.dateText,
                    name = name ?: form.name,
                    scope = scope ?: form.scope,
                    fieldError = if (dateText != null || name != null) null else form.fieldError,
                    alert = if (dateText != null || name != null || scope != null) null else form.alert,
                ),
            )
        }
    }

    fun cancelForm() {
        _uiState.update { it.copy(form = null) }
    }

    fun save() {
        val form = _uiState.value.form ?: return
        if (form.isSaving) return
        val creating = form.editingDate == null
        val isoDate = if (creating) EntryFormLogic.parseDateBr(form.dateText) else form.editingDate
        val problem = if (creating) {
            HolidayLogic.createProblem(isoDate, form.dateText.isNotBlank(), form.name)
        } else {
            HolidayLogic.editProblem(form.name)
        }
        if (problem != null) {
            _uiState.update { it.copy(form = form.copy(fieldError = problem, alert = null)) }
            return
        }
        val wasExisting = creating && HolidayLogic.isExistingDate(_uiState.value.holidays, isoDate)
        viewModelScope.launch {
            _uiState.update { it.copy(form = form.copy(isSaving = true, alert = null)) }
            try {
                if (creating) {
                    repository.create(
                        HolidayCreateDto(
                            date = isoDate!!,
                            name = form.name.trim(),
                            scope = form.scope,
                        ),
                    )
                } else {
                    val original = _uiState.value.holidays.firstOrNull { it.date == form.editingDate }
                        ?: HolidayDto(date = form.editingDate!!, name = form.name, scope = form.scope, version = form.version)
                    repository.update(original, form.name.trim(), form.scope)
                }
                _uiState.update {
                    it.copy(
                        form = null,
                        notice = if (creating) HolidayLogic.savedNotice(wasExisting) else "Feriado atualizado.",
                    )
                }
                reloadAfterWrite()
            } catch (error: HolidayApiException) {
                onWriteRefused(error)
            } catch (error: NetworkException) {
                showFormAlert(AlertPresentation.fromMessage(error.userMessage))
            } catch (error: Exception) {
                showFormAlert(AlertPresentation.fromMessage(messageOf(error)))
            }
        }
    }

    fun toggleEnabled(holiday: HolidayDto) {
        if (!_uiState.value.isWritable || _uiState.value.isSaving) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSaving = true, actionError = null) }
            try {
                repository.setEnabled(holiday, !holiday.enabled)
                _uiState.update { it.copy(isSaving = false) }
                reloadAfterWrite()
            } catch (error: HolidayApiException) {
                _uiState.update { it.copy(isSaving = false) }
                onWriteRefused(error)
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        isSaving = false,
                        actionError = AlertPresentation.fromMessage(messageOf(error)),
                    )
                }
            }
        }
    }

    fun requestDelete(holiday: HolidayDto) {
        if (!_uiState.value.isWritable) return
        _uiState.update { it.copy(pendingDelete = holiday, actionError = null) }
    }

    fun cancelDelete() {
        _uiState.update { it.copy(pendingDelete = null) }
    }

    fun confirmDelete() {
        val holiday = _uiState.value.pendingDelete ?: return
        if (_uiState.value.isSaving) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSaving = true) }
            try {
                repository.delete(holiday)
                _uiState.update {
                    it.copy(pendingDelete = null, isSaving = false, notice = "Feriado excluído.")
                }
                reloadAfterWrite()
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        pendingDelete = null,
                        isSaving = false,
                        actionError = AlertPresentation.fromMessage(messageOf(error)),
                    )
                }
                if (error is HolidayApiException && error.code == "holiday_version_conflict") load()
            }
        }
    }

    /** The guide PDF of Suporte, for reading or sharing (read-only). */
    fun downloadGuide() {
        if (_uiState.value.isDownloadingGuide) return
        viewModelScope.launch {
            _uiState.update { it.copy(isDownloadingGuide = true, guideError = null) }
            try {
                val bytes = guideGateway.guidePdf(sessionManager.validAccessToken())
                _uiState.update { it.copy(isDownloadingGuide = false, guidePdf = bytes) }
            } catch (error: GuideApiException) {
                _uiState.update { it.copy(isDownloadingGuide = false, guideError = error.userMessage) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isDownloadingGuide = false, guideError = messageOf(error)) }
            }
        }
    }

    fun consumeGuide() {
        _uiState.update { it.copy(guidePdf = null) }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    fun dismissActionError() {
        _uiState.update { it.copy(actionError = null) }
    }

    /**
     * A refused write: the catalogue's sentence in the form's single
     * alert panel. A version conflict also re-reads the list at once, so
     * the operator reviews the current values before deciding — the
     * server's own instruction, and the web panel's behaviour.
     */
    private fun onWriteRefused(error: HolidayApiException) {
        showFormAlert(AlertPresentation.fromMessage(error.userMessage, title = "Não foi possível salvar"))
        if (error.code == "holiday_version_conflict") reseedFormAfterConflict()
    }

    /**
     * After a conflict the list is re-read and the open form is reseeded
     * with the row's current name, scope and revision, so the operator
     * reviews the live values in place (the alert stays on screen) and a
     * second save echoes the fresh revision instead of conflicting
     * forever until the form is reopened.
     */
    private fun reseedFormAfterConflict() {
        viewModelScope.launch {
            runCatching { repository.load() }.onSuccess { load ->
                _uiState.update { state ->
                    val form = state.form
                    val fresh = form?.editingDate?.let { date ->
                        load.holidays.firstOrNull { it.date == date }
                    }
                    state.copy(
                        holidays = load.holidays,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                        form = if (form != null && fresh != null) {
                            form.copy(name = fresh.name, scope = fresh.scope, version = fresh.version)
                        } else {
                            form
                        },
                    )
                }
            }
        }
    }

    private fun showFormAlert(alert: AlertContent) {
        _uiState.update { state ->
            val form = state.form
            if (form != null) {
                state.copy(form = form.copy(isSaving = false, alert = alert))
            } else {
                state.copy(isSaving = false, actionError = alert)
            }
        }
    }

    private suspend fun reloadAfterWrite() {
        runCatching { repository.load() }.onSuccess { load ->
            _uiState.update {
                it.copy(
                    holidays = load.holidays,
                    cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                )
            }
        }
    }

    private fun messageOf(error: Exception): String = when (error) {
        is HolidayApiException -> error.userMessage
        is ApiException -> if (error.httpStatus == 401) AuthErrorMessages.SESSION_ENDED else error.userMessage
        is NetworkException -> error.userMessage
        else -> AuthErrorMessages.UNKNOWN
    }
}
