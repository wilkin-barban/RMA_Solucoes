package com.rmasolucoes.app.feature.account

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.core.network.AccountErrorMessages
import com.rmasolucoes.app.core.network.AccountGateway
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RevokeOutcome
import com.rmasolucoes.app.core.network.SessionDto
import com.rmasolucoes.app.core.update.UpdateStatus
import com.rmasolucoes.app.data.update.AppUpdateManager
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class AccountUiState(
    val isLoading: Boolean = true,
    val me: MeDto? = null,
    val sessions: List<SessionDto> = emptyList(),
    val errorMessage: String? = null,
    val biometricEnabled: Boolean = true,
    /** A revoke whose consequence the operator must read before anything moves. */
    val pendingRevoke: SessionDto? = null,
    /** One-shot outcome of the last account action, shown once. */
    val notice: String? = null,
    /** A failed action over the loaded screen: one panel, never stacked. */
    val actionError: String? = null,
    /** The server's own explanation of a partial revoke (409), kept visible. */
    val partialRevokeMessage: String? = null,
    val showPasswordForm: Boolean = false,
    val isChangingPassword: Boolean = false,
    val passwordError: String? = null,
    /** Password changed: every session was revoked server-side; re-login comes next. */
    val passwordChanged: Boolean = false,
    /** The §12 update flow state (increment 7), shared with the Dashboard. */
    val updateStatus: UpdateStatus = UpdateStatus.None,
)

/**
 * Minha Conta, the MVP minimum (Fase 1, increment 6): who is signed in, the
 * account's live sessions by application (Fase 0.2) with remote revoke —
 * the endpoint the backend really exposes, including its honest partial
 * answer —, the password change through the real flow (which revokes
 * every session, this one included), the biometric gate switch, the
 * installed version with its update check, and sign-out. Nothing the
 * backend does not expose is promised here.
 */
@HiltViewModel
class AccountViewModel @Inject constructor(
    private val gateway: AccountGateway,
    private val sessionManager: SessionManager,
    val updateManager: AppUpdateManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(AccountUiState())
    val uiState: StateFlow<AccountUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            updateManager.status.collect { status ->
                _uiState.update { it.copy(updateStatus = status) }
            }
        }
    }

    fun load() {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isLoading = it.me == null,
                    errorMessage = null,
                    biometricEnabled = sessionManager.biometricEnabled(),
                )
            }
            try {
                val me = sessionManager.currentUser()
                val sessions = gateway.sessions(sessionManager.validAccessToken())
                _uiState.update { it.copy(isLoading = false, me = me, sessions = sessions) }
            } catch (error: ApiException) {
                // A 401 reaching this point already went through the authenticator's refresh-and-retry; the session layer ends the session itself when the refresh is refused (audit H-05), so no screen calls logout over a 401 any more.
                if (error.httpStatus == 401) showError(AuthErrorMessages.SESSION_ENDED) else showError(error.userMessage)
            } catch (error: NetworkException) {
                showError(error.userMessage)
            } catch (error: Exception) {
                showError(AuthErrorMessages.UNKNOWN)
            }
            // The update state is the manager's shared one; opening this
            // screen is also one of the §12 silent checks.
            runCatching { updateManager.refresh() }
        }
    }

    fun dismissUpdate() {
        viewModelScope.launch { updateManager.dismiss() }
    }

    fun startUpdateDownload() {
        viewModelScope.launch { runCatching { updateManager.refresh() } }
    }

    fun retryUpdate() {
        viewModelScope.launch { runCatching { updateManager.retry() } }
    }

    fun setBiometricEnabled(enabled: Boolean) {
        viewModelScope.launch {
            sessionManager.setBiometricEnabled(enabled)
            _uiState.update { it.copy(biometricEnabled = enabled) }
        }
    }

    fun requestRevoke(session: SessionDto) {
        _uiState.update { it.copy(pendingRevoke = session, actionError = null) }
    }

    fun dismissRevoke() {
        _uiState.update { it.copy(pendingRevoke = null) }
    }

    fun confirmRevoke() {
        val session = _uiState.value.pendingRevoke ?: return
        _uiState.update { it.copy(pendingRevoke = null) }
        viewModelScope.launch {
            try {
                when (val outcome = gateway.revokeSession(sessionManager.validAccessToken(), session.id)) {
                    is RevokeOutcome.Revoked -> afterRevoke(outcome.current, partialMessage = null)
                    is RevokeOutcome.RevokedPartial ->
                        afterRevoke(outcome.current, partialMessage = outcome.message)
                }
            } catch (error: ApiException) {
                if (error.httpStatus == 401) {
                    showError(AuthErrorMessages.SESSION_ENDED)
                } else {
                    _uiState.update {
                        it.copy(actionError = AccountErrorMessages.forCode(error.code))
                    }
                    load()
                }
            } catch (error: Exception) {
                _uiState.update { it.copy(actionError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    private suspend fun afterRevoke(wasCurrent: Boolean, partialMessage: String?) {
        if (wasCurrent) {
            // Our own session is gone on the server: the local copy ends too.
            sessionManager.logout()
            return
        }
        _uiState.update {
            it.copy(
                partialRevokeMessage = partialMessage,
                notice = if (partialMessage == null) "Sessão encerrada." else null,
            )
        }
        load()
    }

    fun openPasswordForm() {
        _uiState.update { it.copy(showPasswordForm = true, passwordError = null) }
    }

    fun closePasswordForm() {
        _uiState.update { it.copy(showPasswordForm = false, passwordError = null) }
    }

    fun changePassword(current: String, new: String, confirmation: String) {
        val problem = AccountPresentation.passwordProblem(current, new, confirmation)
        if (problem != null) {
            _uiState.update { it.copy(passwordError = problem) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isChangingPassword = true, passwordError = null) }
            try {
                gateway.changePassword(sessionManager.validAccessToken(), current, new)
                // The server revoked EVERY session, this device included:
                // the honest next step is a fresh sign-in with the new password.
                _uiState.update {
                    it.copy(isChangingPassword = false, showPasswordForm = false, passwordChanged = true)
                }
            } catch (error: ApiException) {
                _uiState.update {
                    it.copy(
                        isChangingPassword = false,
                        passwordError = if (error.httpStatus == 401) {
                            error.userMessage
                        } else {
                            AccountErrorMessages.forCode(error.code)
                        },
                    )
                }
                if (error.httpStatus == 401) showError(AuthErrorMessages.SESSION_ENDED)
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(isChangingPassword = false, passwordError = AuthErrorMessages.UNKNOWN)
                }
            }
        }
    }

    /** The operator read the password-changed notice: end the local session. */
    fun acknowledgePasswordChanged() {
        viewModelScope.launch { sessionManager.logout() }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    fun dismissPartialRevokeMessage() {
        _uiState.update { it.copy(partialRevokeMessage = null) }
    }

    fun logout() {
        viewModelScope.launch { sessionManager.logout() }
    }

    private fun showError(message: String) {
        _uiState.update { it.copy(isLoading = false, errorMessage = message) }
    }
}
