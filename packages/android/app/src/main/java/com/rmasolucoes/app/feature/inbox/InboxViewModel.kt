package com.rmasolucoes.app.feature.inbox

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.NetworkException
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
)

/**
 * The notice centre's minimal functional list (Fase 1, increment 2): the
 * per-user mailbox of Fase 0.3 with read state — tap to mark read, and
 * "marcar todos". Deep links into each record arrive with their modules;
 * here a tap only marks the notice as read, honestly.
 */
@HiltViewModel
class InboxViewModel @Inject constructor(
    private val gateway: DashboardGateway,
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(InboxUiState())
    val uiState: StateFlow<InboxUiState> = _uiState.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.items.isEmpty(), errorMessage = null) }
            try {
                val page = gateway.inbox(sessionManager.validAccessToken(), limit = 50)
                _uiState.update {
                    it.copy(isLoading = false, items = page.items, unreadCount = page.unreadCount)
                }
            } catch (error: ApiException) {
                if (error.httpStatus == 401) sessionManager.logout() else showError(error.userMessage)
            } catch (error: NetworkException) {
                showError(error.userMessage)
            } catch (error: Exception) {
                showError(AuthErrorMessages.UNKNOWN)
            }
        }
    }

    fun markRead(item: InboxItemDto) {
        if (item.readAt != null) return
        viewModelScope.launch {
            try {
                val updated = gateway.markInboxRead(sessionManager.validAccessToken(), item.id)
                _uiState.update { state ->
                    state.copy(
                        items = state.items.map { if (it.id == updated.id) updated else it },
                        unreadCount = (state.unreadCount - 1).coerceAtLeast(0),
                    )
                }
            } catch (error: Exception) {
                // Marking read is best-effort in the list: a failed call keeps
                // the item unread and the next load tells the truth.
            }
        }
    }

    fun markAllRead() {
        viewModelScope.launch {
            try {
                gateway.markAllInboxRead(sessionManager.validAccessToken())
                load()
            } catch (error: Exception) {
                // Same best-effort rule as markRead.
            }
        }
    }

    private fun showError(message: String) {
        _uiState.update { it.copy(isLoading = false, errorMessage = message) }
    }
}
