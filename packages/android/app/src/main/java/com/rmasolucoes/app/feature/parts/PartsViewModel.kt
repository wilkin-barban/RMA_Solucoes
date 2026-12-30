package com.rmasolucoes.app.feature.parts

import android.content.Context
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.EquipmentDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PartApiException
import com.rmasolucoes.app.core.network.PartErrorMessages
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.parts.EntryPartsData
import com.rmasolucoes.app.data.parts.PartDraft
import com.rmasolucoes.app.data.parts.PartFormLogic
import com.rmasolucoes.app.data.parts.PartWithPhotos
import com.rmasolucoes.app.data.parts.PartsRepository
import com.rmasolucoes.app.data.parts.PhotoUploadManager
import com.rmasolucoes.app.data.parts.PhotoUploadScheduler
import com.rmasolucoes.app.data.parts.QueuedPhoto
import com.rmasolucoes.app.data.parts.QueuedPhotoFiles
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File
import javax.inject.Inject

data class PartFormState(
    val draft: PartDraft,
    /**
     * The cost field's own value, cursor and all, living in the form
     * state like the contract money fields: a copy remembered inside the
     * composable desynced from Gboard's composition and interleaved the
     * digits. [PartDraft.costText] stays its text, for the form logic.
     */
    val costField: TextFieldValue = TextFieldValue(""),
    val alert: AlertContent? = null,
    val isSaving: Boolean = false,
)

data class PartsUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    val data: EntryPartsData? = null,
    /** When the visible list is the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    val equipments: List<EquipmentDto> = emptyList(),
    val form: PartFormState? = null,
    val pendingDeletePart: PartWithPhotos? = null,
    val pendingDeletePhoto: Pair<PartWithPhotos, com.rmasolucoes.app.core.network.PartPhotoDto>? = null,
    /** One-shot outcome of the last action, shown once. */
    val notice: String? = null,
    /** A failed action over a loaded list: one panel, never stacked. */
    val actionError: String? = null,
    /** The upload queue records of this entry's parts, with their visible state. */
    val queuedPhotos: List<QueuedPhoto> = emptyList(),
) {
    /** Parts of a closed month, or read from the offline snapshot, are read-only. */
    fun isWritable(monthClosed: Boolean, readOnlyArg: Boolean): Boolean =
        !monthClosed && !readOnlyArg && cachedAtLabel == null
}

/**
 * Peças of one visit (Fase 1, increment 4): the server's parts with their
 * Antes/Depois photos, the part form with the web's rules (closed month,
 * version-pinned edit, one machine pre-selected), native camera/gallery
 * photos compressed on the device, and the upload queue — the app's only
 * deferred write — draining in the foreground and through WorkManager.
 */
@HiltViewModel
class PartsViewModel @Inject constructor(
    private val repository: PartsRepository,
    private val entriesRepository: EntriesRepository,
    private val uploadManager: PhotoUploadManager,
    private val queuedFiles: QueuedPhotoFiles,
    private val sessionManager: SessionManager,
    @ApplicationContext private val context: Context,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {

    val entryId: String = checkNotNull(savedStateHandle["entryId"])
    val entryDate: String = savedStateHandle["entryDate"] ?: ""
    val monthClosed: Boolean = savedStateHandle["monthClosed"] ?: false
    private val clientId: String = checkNotNull(savedStateHandle["clientId"])
    val readOnlyArg: Boolean = savedStateHandle["readOnly"] ?: false

    private val _uiState = MutableStateFlow(PartsUiState())
    val uiState: StateFlow<PartsUiState> = _uiState.asStateFlow()

    private var knownQueuedIds: Set<String> = emptySet()

    init {
        viewModelScope.launch {
            uploadManager.ensureLoaded()
            uploadManager.queue.collect { queue ->
                val mine = queue.filter { record ->
                    _uiState.value.data?.items?.any { it.part.id == record.partId } == true ||
                        record.partId in knownPartIds
                }
                val currentIds = mine.map { it.id }.toSet()
                val completed = knownQueuedIds - currentIds
                knownQueuedIds = currentIds
                _uiState.update { it.copy(queuedPhotos = mine) }
                // A queued photo that left the queue reached the server (or
                // was discarded): re-read the parts so its thumbnail shows.
                if (completed.isNotEmpty() && _uiState.value.data != null) refreshParts()
            }
        }
    }

    private val knownPartIds = mutableSetOf<String>()

    fun load() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.data == null, errorMessage = null) }
            try {
                val load = repository.loadParts(entryId)
                knownPartIds += load.data.items.map { it.part.id }
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        data = load.data,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                        queuedPhotos = uploadManager.queue.value.filter { record ->
                            record.partId in knownPartIds
                        },
                    )
                }
                uploadManager.kick(viewModelScope)
            } catch (error: Exception) {
                showLoadError(error)
            }
            try {
                val equipments = entriesRepository.equipments(clientId)
                _uiState.update { it.copy(equipments = equipments) }
            } catch (error: Exception) {
                // The parts still read without the machine names; the form
                // simply cannot offer the selector until a reload succeeds.
            }
        }
    }

    fun refreshParts() {
        if (_uiState.value.cachedAtLabel != null) return
        viewModelScope.launch {
            try {
                val load = repository.loadParts(entryId)
                knownPartIds += load.data.items.map { it.part.id }
                _uiState.update { it.copy(data = load.data, cachedAtLabel = null) }
            } catch (error: Exception) {
                // $NOTE
            }
        }
    }

    // --- Part form -----------------------------------------------------------

    fun startNewPart() {
        if (!writable()) return
        val draft = PartFormLogic.blankDraft(_uiState.value.equipments.map { it.id })
        _uiState.update {
            it.copy(form = PartFormState(draft = draft, costField = costFieldOf(draft)), actionError = null)
        }
    }

    fun startEditPart(item: PartWithPhotos) {
        if (!writable()) return
        val draft = PartFormLogic.draftFrom(item.part)
        _uiState.update {
            it.copy(form = PartFormState(draft = draft, costField = costFieldOf(draft)), actionError = null)
        }
    }

    private fun costFieldOf(draft: PartDraft): TextFieldValue =
        TextFieldValue(draft.costText, TextRange(draft.costText.length))

    /**
     * The part cost typed: the money mask runs here, in the ViewModel,
     * like the contract money handlers — the field value (text and
     * selection) lives in the form state, so the IME's composition can
     * never desync from a copy remembered inside the composable.
     */
    fun onCostChange(value: TextFieldValue) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            val masked = ContractFormLogic.maskMoneyWithCursor(value.text, value.selection.end)
            current.copy(
                form = form.copy(
                    draft = form.draft.copy(costText = masked.text),
                    costField = masked,
                    alert = null,
                ),
            )
        }
    }

    fun cancelForm() {
        _uiState.update { it.copy(form = null) }
    }

    fun updateDraft(draft: PartDraft) {
        _uiState.update { current ->
            val form = current.form ?: return@update current
            current.copy(form = form.copy(draft = draft, alert = null))
        }
    }

    fun savePart() {
        val form = _uiState.value.form ?: return
        if (!writable()) return
        val validation = PartFormLogic.validationError(form.draft)
        if (validation != null) {
            _uiState.update {
                it.copy(form = form.copy(alert = AlertContent("Confira o formulário", validation)))
            }
            return
        }
        _uiState.update { it.copy(form = form.copy(isSaving = true, alert = null)) }
        viewModelScope.launch {
            try {
                val saved = if (form.draft.editingId != null) {
                    repository.update(form.draft.editingId, PartFormLogic.toUpdate(form.draft)!!)
                } else {
                    repository.create(PartFormLogic.toInput(form.draft, entryId)!!)
                }
                knownPartIds += saved.id
                _uiState.update {
                    it.copy(
                        form = null,
                        notice = if (form.draft.editingId != null) {
                            "Peça «${saved.name}» atualizada."
                        } else {
                            "Peça «${saved.name}» adicionada."
                        },
                    )
                }
                refreshParts()
            } catch (error: Exception) {
                if (isAuthFailure(error)) {
                    // Session over (audit H-05): the gate reacts on its own.
                    return@launch
                }
                _uiState.update { current ->
                    val currentForm = current.form ?: return@update current
                    current.copy(form = currentForm.copy(isSaving = false, alert = alertFor(error)))
                }
                if (error is PartApiException && error.code == "part_version_conflict") refreshParts()
            }
        }
    }

    // --- Delete part / photo ---------------------------------------------------

    fun requestDeletePart(item: PartWithPhotos) {
        if (!writable()) return
        _uiState.update { it.copy(pendingDeletePart = item, actionError = null) }
    }

    fun dismissDeletePart() {
        _uiState.update { it.copy(pendingDeletePart = null) }
    }

    fun confirmDeletePart() {
        val item = _uiState.value.pendingDeletePart ?: return
        _uiState.update { it.copy(pendingDeletePart = null) }
        viewModelScope.launch {
            try {
                repository.delete(item.part.id)
                uploadManager.discardPart(item.part.id)
                _uiState.update { it.copy(notice = "Peça «${item.part.name}» excluída.") }
                refreshParts()
            } catch (error: Exception) {
                showActionError(error)
            }
        }
    }

    fun requestDeletePhoto(item: PartWithPhotos, photo: com.rmasolucoes.app.core.network.PartPhotoDto) {
        if (!writable()) return
        _uiState.update { it.copy(pendingDeletePhoto = item to photo, actionError = null) }
    }

    fun dismissDeletePhoto() {
        _uiState.update { it.copy(pendingDeletePhoto = null) }
    }

    fun confirmDeletePhoto() {
        val pending = _uiState.value.pendingDeletePhoto ?: return
        _uiState.update { it.copy(pendingDeletePhoto = null) }
        viewModelScope.launch {
            try {
                repository.deletePhoto(pending.first.part.id, pending.second.id)
                _uiState.update { it.copy(notice = "Foto excluída.") }
                refreshParts()
            } catch (error: Exception) {
                showActionError(error)
            }
        }
    }

    // --- Photos: capture, queue, retry ----------------------------------------

    /**
     * A photo was captured or picked and compressed on the device: it joins
     * the upload queue and a drain starts at once. Without a connection the
     * photo simply waits, with its «Aguardando envio» seal — WorkManager
     * retries when the network returns.
     */
    fun onPhotoReady(partId: String, kind: String, bytes: ByteArray) {
        viewModelScope.launch {
            uploadManager.enqueue(partId, kind, bytes)
            PhotoUploadScheduler.schedule(context)
            uploadManager.kick(viewModelScope)
        }
    }

    fun retryQueued(id: String) {
        viewModelScope.launch {
            uploadManager.retry(id)
            PhotoUploadScheduler.schedule(context)
            uploadManager.kick(viewModelScope)
        }
    }

    fun discardQueued(id: String) {
        viewModelScope.launch { uploadManager.discard(id) }
    }

    /** Bytes of one server photo (thumbnail/viewer); null when they cannot be read now. */
    suspend fun serverPhotoBytes(partId: String, photoId: String): ByteArray? =
        runCatching { repository.photoBytes(partId, photoId) }.getOrNull()

    /** The local file of one queued photo, for its thumbnail while it waits. */
    fun queuedPhotoFile(id: String): File = queuedFiles.fileFor(id)

    /** A picked/captured image could not be read on this device: nothing was queued. */
    fun showPhotoReadFailure() {
        _uiState.update {
            it.copy(actionError = "Não foi possível ler esta foto. Escolha outra imagem e tente novamente.")
        }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    fun dismissActionError() {
        _uiState.update { it.copy(actionError = null) }
    }

    // --- Helpers ----------------------------------------------------------------

    fun writable(): Boolean = _uiState.value.isWritable(monthClosed, readOnlyArg)

    private fun isAuthFailure(error: Exception): Boolean =
        (error is ApiException && error.httpStatus == 401) ||
            (error is PartApiException && error.httpStatus == 401)

    private fun alertFor(error: Exception): AlertContent = when (error) {
        is PartApiException -> AlertContent(
            title = PartErrorMessages.titleFor(error.code),
            body = error.userMessage,
            detail = error.serverMessage?.takeIf { it.isNotBlank() && it != error.userMessage },
        )
        is NetworkException -> AlertContent("Sem conexão", error.userMessage)
        else -> AlertContent("Não foi possível concluir", AuthErrorMessages.UNKNOWN)
    }

    private suspend fun showLoadError(error: Exception) {
        when {
            isAuthFailure(error) -> _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.SESSION_ENDED) }
            error is NetworkException -> _uiState.update {
                if (it.data == null) it.copy(isLoading = false, errorMessage = error.userMessage)
                else it.copy(isLoading = false)
            }
            error is PartApiException -> _uiState.update {
                it.copy(isLoading = false, errorMessage = error.userMessage)
            }
            error is ApiException -> _uiState.update {
                it.copy(isLoading = false, errorMessage = error.userMessage)
            }
            else -> _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.UNKNOWN) }
        }
    }

    private suspend fun showActionError(error: Exception) {
        if (isAuthFailure(error)) {
            _uiState.update { it.copy(actionError = AuthErrorMessages.SESSION_ENDED) }
            return
        }
        val message = when (error) {
            is PartApiException -> error.userMessage
            is NetworkException -> error.userMessage
            is ApiException -> error.userMessage
            else -> AuthErrorMessages.UNKNOWN
        }
        _uiState.update { it.copy(actionError = message) }
    }
}
