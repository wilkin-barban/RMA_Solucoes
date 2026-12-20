package com.rmasolucoes.app.feature.trash

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertContent
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuditEventDto
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.TrashApiException
import com.rmasolucoes.app.core.network.TrashDto
import com.rmasolucoes.app.data.clients.ClientsRepository
import com.rmasolucoes.app.data.dashboard.DashboardRepository
import com.rmasolucoes.app.data.history.HistoryCacheStore
import com.rmasolucoes.app.data.trash.TrashLogic
import com.rmasolucoes.app.data.trash.TrashRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** A restore waiting for the operator's confirmation, with the record's name for the dialog. */
data class TrashRestoreRequest(
    /** TrashLogic.KIND_CLIENTS or TrashLogic.KIND_CONTRACTS (one record of that section). */
    val kind: String,
    val id: String,
    val name: String,
)

data class TrashUiState(
    val isLoading: Boolean = true,
    val errorMessage: String? = null,
    val trash: TrashDto? = null,
    val audit: List<AuditEventDto> = emptyList(),
    val auditHasMore: Boolean = false,
    val auditAvailable: Boolean = true,
    val isLoadingMoreAudit: Boolean = false,
    /** When the visible lists are the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    val isSaving: Boolean = false,
    /** One-shot outcome of a finished restore or purge, shown once. */
    val notice: String? = null,
    /** One-shot outcome of a failed restore or purge, shown once in the single alert card. */
    val actionError: AlertContent? = null,
    val restoreRequest: TrashRestoreRequest? = null,
    /** The purge section waiting for its strong confirmation (a TrashLogic kind), or null. */
    val purgeKind: String? = null,
    /** The purge checkbox: the definitive action stays disabled until it is on. */
    val purgeConfirmed: Boolean = false,
) {
    /** A list read from the offline snapshot is read-only, like the rest of the app. */
    val isWritable: Boolean get() = cachedAtLabel == null
}

/**
 * Lixeira (Fase 2, increment 4): the web panel's trash on the phone —
 * trashed clients and contracts with who sent them and when, the audit
 * trail, restore in the server's order (the client before its contract)
 * and the definitive purge behind the house's strong confirmation (the
 * whole ConfirmationRow must be ticked before «Esvaziar» wakes up; the
 * server still backs up before deleting). Every accepted write re-reads
 * the trash and refreshes the neighbours the rest of the app reads —
 * Clientes, the Dashboard and, after a purge (which deletes closings
 * with their contracts), the Histórico snapshots.
 */
@HiltViewModel
class TrashViewModel @Inject constructor(
    private val repository: TrashRepository,
    private val clientsRepository: ClientsRepository,
    private val dashboardRepository: DashboardRepository,
    private val historyCache: HistoryCacheStore,
) : ViewModel() {

    private val _uiState = MutableStateFlow(TrashUiState())
    val uiState: StateFlow<TrashUiState> = _uiState.asStateFlow()

    init {
        reload()
    }

    fun load() {
        reload()
    }

    fun reload() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.trash == null, errorMessage = null) }
            try {
                val load = repository.load()
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        trash = load.trash,
                        audit = load.audit,
                        auditHasMore = load.auditHasMore,
                        auditAvailable = load.auditAvailable,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                    )
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        trash = null,
                        audit = emptyList(),
                        auditHasMore = false,
                        cachedAtLabel = null,
                        errorMessage = messageOf(error),
                    )
                }
            }
        }
    }

    fun loadMoreAudit() {
        val state = _uiState.value
        if (!state.auditHasMore || state.isLoadingMoreAudit || !state.isWritable) return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingMoreAudit = true) }
            try {
                val next = repository.loadMoreAudit(state.audit.size)
                _uiState.update {
                    it.copy(
                        isLoadingMoreAudit = false,
                        audit = it.audit + next,
                        auditHasMore = TrashLogic.auditHasMore(next.size),
                    )
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        isLoadingMoreAudit = false,
                        actionError = AlertPresentation.fromMessage(
                            messageOf(error),
                            title = "Não foi possível carregar mais eventos",
                        ),
                    )
                }
            }
        }
    }

    // ── Restore ──────────────────────────────────────────────────────────

    fun requestRestore(request: TrashRestoreRequest) {
        if (_uiState.value.isSaving || !_uiState.value.isWritable) return
        _uiState.update { it.copy(restoreRequest = request, actionError = null) }
    }

    fun cancelRestore() {
        _uiState.update { it.copy(restoreRequest = null) }
    }

    fun confirmRestore() {
        val request = _uiState.value.restoreRequest ?: return
        if (_uiState.value.isSaving) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSaving = true, restoreRequest = null) }
            try {
                if (request.kind == TrashLogic.KIND_CLIENTS) {
                    repository.restoreClient(request.id)
                } else {
                    repository.restoreContract(request.id)
                }
                afterWrite()
                _uiState.update {
                    it.copy(
                        isSaving = false,
                        notice = if (request.kind == TrashLogic.KIND_CLIENTS) {
                            "Cliente restaurado."
                        } else {
                            "Contrato restaurado."
                        },
                    )
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        isSaving = false,
                        actionError = AlertPresentation.fromMessage(
                            messageOf(error),
                            title = "Não foi possível restaurar",
                        ),
                    )
                }
                reloadQuietly()
            }
        }
    }

    // ── Purge (strong confirmation) ─────────────────────────────────────

    fun requestPurge(kind: String) {
        val state = _uiState.value
        val trash = state.trash ?: return
        if (state.isSaving || !state.isWritable || !TrashLogic.canPurge(trash, kind)) return
        _uiState.update { it.copy(purgeKind = kind, purgeConfirmed = false, actionError = null) }
    }

    fun setPurgeConfirmed(confirmed: Boolean) {
        _uiState.update { it.copy(purgeConfirmed = confirmed) }
    }

    fun cancelPurge() {
        _uiState.update { it.copy(purgeKind = null, purgeConfirmed = false) }
    }

    fun confirmPurge() {
        val state = _uiState.value
        val kind = state.purgeKind ?: return
        // The strong confirmation is a rule, not a hint: without the
        // ticked row the definitive action does not run at all.
        if (!state.purgeConfirmed || state.isSaving) return
        viewModelScope.launch {
            _uiState.update { it.copy(isSaving = true, purgeKind = null, purgeConfirmed = false) }
            try {
                val result = repository.purge(kind)
                afterWrite()
                // A purge deletes closings with their contracts: the
                // Histórico snapshots may no longer be the server's truth.
                runCatching { historyCache.clear() }
                _uiState.update {
                    it.copy(isSaving = false, notice = TrashLogic.purgeResultNotice(result))
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(
                        isSaving = false,
                        actionError = AlertPresentation.fromMessage(
                            messageOf(error),
                            title = "Não foi possível esvaziar a lixeira",
                        ),
                    )
                }
                reloadQuietly()
            }
        }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    fun consumeActionError() {
        _uiState.update { it.copy(actionError = null) }
    }

    /** Re-read the trash and refresh the neighbours a write changes (best effort). */
    private suspend fun afterWrite() {
        runCatching {
            val load = repository.load()
            _uiState.update {
                it.copy(
                    trash = load.trash,
                    audit = load.audit,
                    auditHasMore = load.auditHasMore,
                    auditAvailable = load.auditAvailable,
                    cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                )
            }
        }
        runCatching { clientsRepository.load() }
        runCatching { dashboardRepository.load() }
    }

    /** After a refused write the list may have changed elsewhere: re-read without touching the alert. */
    private fun reloadQuietly() {
        viewModelScope.launch {
            runCatching {
                val load = repository.load()
                _uiState.update {
                    it.copy(
                        trash = load.trash,
                        audit = load.audit,
                        auditHasMore = load.auditHasMore,
                        auditAvailable = load.auditAvailable,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                    )
                }
            }
        }
    }

    private fun messageOf(error: Exception): String = when (error) {
        is TrashApiException -> error.userMessage
        is ApiException -> error.userMessage
        is NetworkException -> error.userMessage
        else -> AuthErrorMessages.UNKNOWN
    }
}
