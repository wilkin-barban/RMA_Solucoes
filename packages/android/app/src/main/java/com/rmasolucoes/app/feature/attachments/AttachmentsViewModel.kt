package com.rmasolucoes.app.feature.attachments

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.EntryApiException
import com.rmasolucoes.app.core.network.EntryAttachmentDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.entries.AttachmentsRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class AttachmentsUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    val attachments: List<EntryAttachmentDto> = emptyList(),
    val isUploading: Boolean = false,
    val pendingDelete: EntryAttachmentDto? = null,
    /** One-shot outcome of the last action ("Anexo adicionado."), shown once. */
    val notice: String? = null,
    /** A failed action over a loaded list: one panel, never stacked. */
    val actionError: String? = null,
    /** The attachment the operator asked to open outside the app, with its bytes. */
    val toOpen: Pair<EntryAttachmentDto, ByteArray>? = null,
)

/**
 * Anexos de uma visita (auditoria Android 2026-12, Fase 6): a evidência em
 * imagens do lançamento — ver, abrir, fotografar/escolher e excluir —
 * contra os endpoints que o backend já expunha e que congelam com o mês
 * (409 `closing_closed`, com o motivo no catálogo de lançamentos, nunca um
 * erro genérico). Ao contrário das fotos de peças, o anexo não entra em
 * fila offline: é uma escrita do lançamento, e escritas de lançamento
 * nunca são enfileiradas — sem conexão, a ação falha na hora.
 */
@HiltViewModel
class AttachmentsViewModel @Inject constructor(
    private val repository: AttachmentsRepository,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {

    val entryId: String = checkNotNull(savedStateHandle["entryId"])
    val entryDate: String = savedStateHandle["entryDate"] ?: ""
    val monthClosed: Boolean = savedStateHandle["monthClosed"] ?: false
    private val readOnlyArg: Boolean = savedStateHandle["readOnly"] ?: false

    private val _uiState = MutableStateFlow(AttachmentsUiState())
    val uiState: StateFlow<AttachmentsUiState> = _uiState.asStateFlow()

    /** Attachments of a closed month, or opened from a read-only snapshot, are read-only. */
    fun writable(): Boolean = !monthClosed && !readOnlyArg

    fun load() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.attachments.isEmpty(), errorMessage = null) }
            try {
                val attachments = repository.attachments(entryId)
                _uiState.update { it.copy(isLoading = false, attachments = attachments) }
            } catch (error: Exception) {
                showLoadError(error)
            }
        }
    }

    private fun refresh() {
        viewModelScope.launch {
            runCatching { repository.attachments(entryId) }
                .onSuccess { attachments -> _uiState.update { it.copy(attachments = attachments) } }
        }
    }

    // --- Upload ----------------------------------------------------------------

    /**
     * A photo was captured or picked and compressed on the device (the
     * parts pattern): it uploads at once. The server's answer decides —
     * a month that closed in the meantime answers `closing_closed` and
     * the operator reads that reason, never a generic failure.
     */
    fun onPhotoReady(bytes: ByteArray) {
        if (!writable()) return
        _uiState.update { it.copy(isUploading = true, actionError = null) }
        viewModelScope.launch {
            try {
                repository.upload(entryId, bytes)
                _uiState.update { it.copy(isUploading = false, notice = "Anexo adicionado.") }
                refresh()
            } catch (error: Exception) {
                _uiState.update { it.copy(isUploading = false) }
                if (isAuthFailure(error)) {
                    // Session over (audit H-05): the gate reacts on its own.
                    return@launch
                }
                showActionError(error)
            }
        }
    }

    /** A picked/captured image could not be read on this device: nothing was uploaded. */
    fun showPhotoReadFailure() {
        _uiState.update {
            it.copy(actionError = "Não foi possível ler esta imagem. Escolha outra e tente novamente.")
        }
    }

    // --- Delete ------------------------------------------------------------------

    fun requestDelete(attachment: EntryAttachmentDto) {
        if (!writable()) return
        _uiState.update { it.copy(pendingDelete = attachment, actionError = null) }
    }

    fun dismissDelete() {
        _uiState.update { it.copy(pendingDelete = null) }
    }

    fun confirmDelete() {
        val pending = _uiState.value.pendingDelete ?: return
        _uiState.update { it.copy(pendingDelete = null) }
        viewModelScope.launch {
            try {
                repository.delete(entryId, pending.id)
                _uiState.update { it.copy(notice = "Anexo excluído.") }
                refresh()
            } catch (error: Exception) {
                if (isAuthFailure(error)) {
                    // Session over (audit H-05): the gate reacts on its own.
                    return@launch
                }
                showActionError(error)
            }
        }
    }

    // --- Read / open ---------------------------------------------------------------

    /** Bytes of one attachment (thumbnail/viewer); null when they cannot be read now. */
    suspend fun attachmentBytes(attachment: EntryAttachmentDto): ByteArray? =
        runCatching { repository.bytes(entryId, attachment.id) }.getOrNull()

    /** Loads the bytes so the screen can hand the file to a system viewer. */
    fun requestOpen(attachment: EntryAttachmentDto) {
        viewModelScope.launch {
            try {
                val bytes = repository.bytes(entryId, attachment.id)
                _uiState.update { it.copy(toOpen = attachment to bytes) }
            } catch (error: Exception) {
                if (isAuthFailure(error)) {
                    // Session over (audit H-05): the gate reacts on its own.
                    return@launch
                }
                showActionError(error)
            }
        }
    }

    fun consumeOpen() {
        _uiState.update { it.copy(toOpen = null) }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    fun dismissActionError() {
        _uiState.update { it.copy(actionError = null) }
    }

    // --- Helpers -------------------------------------------------------------------

    private fun isAuthFailure(error: Exception): Boolean =
        (error is ApiException && error.httpStatus == 401) ||
            (error is EntryApiException && error.httpStatus == 401)

    private fun showLoadError(error: Exception) {
        val message = when {
            isAuthFailure(error) -> AuthErrorMessages.SESSION_ENDED
            error is NetworkException -> error.userMessage
            error is EntryApiException -> error.userMessage
            error is ApiException -> error.userMessage
            else -> AuthErrorMessages.UNKNOWN
        }
        _uiState.update { it.copy(isLoading = false, errorMessage = message) }
    }

    private fun showActionError(error: Exception) {
        val message = when (error) {
            is EntryApiException -> error.userMessage
            is NetworkException -> error.userMessage
            is ApiException -> error.userMessage
            else -> AuthErrorMessages.UNKNOWN
        }
        _uiState.update { it.copy(actionError = message) }
    }
}
