package com.rmasolucoes.app.feature.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HomeUiState(
    val isLoading: Boolean = true,
    val operatorName: String = "",
    val operatorEmail: String = "",
    val sessionExpiresAt: String? = null,
    val errorMessage: String? = null,
    val isSigningOut: Boolean = false,
)

/**
 * The minimal post-login home of this increment: it proves the session is
 * alive against the real server by reading `/api/auth/me`, shows who is
 * signed in, and offers sign-out. The Dashboard of the MVP (radar, monthly
 * totals, update card) arrives in the next Fase 1 increment.
 */
@HiltViewModel
class HomeViewModel @Inject constructor(
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(HomeUiState())
    val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

    init {
        load()
    }

    fun load() {
        _uiState.update { it.copy(isLoading = true, errorMessage = null) }
        viewModelScope.launch {
            try {
                val me = sessionManager.currentUser()
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        operatorName = me.name,
                        operatorEmail = me.email,
                        sessionExpiresAt = me.sessionExpiresAt,
                    )
                }
            } catch (error: ApiException) {
                if (error.httpStatus == 401) {
                    // Session over: end it locally; the root returns to login.
                    sessionManager.logout()
                } else {
                    _uiState.update { it.copy(isLoading = false, errorMessage = error.userMessage) }
                }
            } catch (error: NetworkException) {
                _uiState.update { it.copy(isLoading = false, errorMessage = error.userMessage) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun logout() {
        _uiState.update { it.copy(isSigningOut = true) }
        viewModelScope.launch {
            sessionManager.logout()
        }
    }
}
