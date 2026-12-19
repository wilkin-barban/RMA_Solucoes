package com.rmasolucoes.app.feature.inbox

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.update.UpdateStatus
import com.rmasolucoes.app.data.update.AppUpdateManager
import com.rmasolucoes.app.data.inbox.InboxPaging
import com.rmasolucoes.app.data.inbox.InboxRepository
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class InboxUiState(
    val isLoading: Boolean = true,
    val items: List<InboxItemDto> = emptyList(),
    val unreadCount: Int = 0,
    val errorMessage: String? = null,
    /** When the visible page is the offline snapshot: its fetch time label. */
    val cachedAtLabel: String? = null,
    val isLoadingMore: Boolean = false,
    val endReached: Boolean = false,
    /** The notice expanded in place (its destination is [InboxDestination.None]). */
    val expandedId: String? = null,
    /** The notice a system notification asked the centre to highlight. */
    val focusedId: String? = null,
    /** §12: the update state also lives here, as a silent notice. */
    val updateStatus: UpdateStatus = UpdateStatus.None,
    val showUpdateNotes: Boolean = false,
) {
    val isOffline: Boolean get() = cachedAtLabel != null
}

/**
 * The complete notice centre (Fase 1, increment 6): the whole Fase 0.3
 * mailbox with cursor pagination, day grouping in the screen, deep links
 * resolved from the notice's own fields, read state written on the server,
 * the read cache of decision 2A for offline viewing, and the §12 update
 * notice living here as one more silent item.
 */
@HiltViewModel
class InboxViewModel @Inject constructor(
    private val repository: InboxRepository,
    val updateManager: AppUpdateManager,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(InboxUiState())
    val uiState: StateFlow<InboxUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            updateManager.status.collect { status ->
                _uiState.update { it.copy(updateStatus = status) }
            }
        }
    }

    fun load(focusItemId: String? = null) {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isLoading = it.items.isEmpty(),
                    errorMessage = null,
                    focusedId = focusItemId ?: it.focusedId,
                    expandedId = focusItemId ?: it.expandedId,
                )
            }
            try {
                val load = repository.firstPage()
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        items = load.items,
                        unreadCount = load.unreadCount,
                        cachedAtLabel = load.cachedAtEpochMs?.let { epoch -> BrFormat.timeLabel(epoch) },
                        endReached = load.items.size < InboxRepository.PAGE_SIZE,
                    )
                }
            } catch (error: ApiException) {
                // A 401 reaching this point already went through the authenticator's refresh-and-retry; the session layer ends the session itself when the refresh is refused (audit H-05), so no screen calls logout over a 401 any more.
                if (error.httpStatus == 401) showError(AuthErrorMessages.SESSION_ENDED) else showError(error.userMessage)
            } catch (error: NetworkException) {
                showError(error.userMessage)
            } catch (error: Exception) {
                showError(AuthErrorMessages.UNKNOWN)
            }
            // The update check is independent and silent, as on the Dashboard.
            runCatching { updateManager.refresh() }
        }
    }

    fun loadMore() {
        val state = _uiState.value
        if (state.isLoading || state.isLoadingMore || state.endReached || state.isOffline) return
        val last = state.items.lastOrNull() ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingMore = true) }
            try {
                val page = repository.nextPage(beforeId = last.id)
                _uiState.update {
                    it.copy(
                        isLoadingMore = false,
                        items = InboxPaging.merge(it.items, page.items),
                        unreadCount = page.unreadCount,
                        endReached = page.items.size < InboxRepository.PAGE_SIZE,
                    )
                }
            } catch (error: Exception) {
                // A failed older page keeps what is on screen; scrolling
                // again retries. The centre never loses the loaded notices.
                _uiState.update { it.copy(isLoadingMore = false) }
            }
        }
    }

    fun markRead(item: InboxItemDto) {
        if (item.readAt != null) return
        viewModelScope.launch {
            try {
                val updated = repository.markRead(item)
                _uiState.update { state ->
                    state.copy(
                        items = state.items.map { if (it.id == updated.id) updated else it },
                        unreadCount = (state.unreadCount - 1).coerceAtLeast(0),
                    )
                }
            } catch (error: Exception) {
                // Marking read is server-first: a failed call keeps the item
                // unread and the next load tells the truth.
            }
        }
    }

    fun markAllRead() {
        viewModelScope.launch {
            try {
                repository.markAllRead()
                load()
            } catch (error: Exception) {
                // Same best-effort rule as markRead.
            }
        }
    }

    fun toggleExpanded(item: InboxItemDto) {
        _uiState.update {
            it.copy(expandedId = if (it.expandedId == item.id) null else item.id)
        }
    }

    fun openUpdateNotes() {
        _uiState.update { it.copy(showUpdateNotes = true) }
    }

    fun closeUpdateNotes() {
        _uiState.update { it.copy(showUpdateNotes = false) }
    }

    fun dismissUpdate() {
        viewModelScope.launch {
            updateManager.dismiss()
            _uiState.update { it.copy(showUpdateNotes = false) }
        }
    }

    fun startUpdateDownload() {
        viewModelScope.launch { runCatching { updateManager.refresh() } }
    }

    fun retryUpdate() {
        viewModelScope.launch { runCatching { updateManager.retry() } }
    }

    private fun showError(message: String) {
        _uiState.update { it.copy(isLoading = false, errorMessage = message) }
    }
}
