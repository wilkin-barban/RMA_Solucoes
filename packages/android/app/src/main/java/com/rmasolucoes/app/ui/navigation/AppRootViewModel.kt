package com.rmasolucoes.app.ui.navigation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Drives the three gates of the app root: sign-in form, biometric lock over a
 * saved session, and the signed-in shell. Everything else (screens, modules)
 * lives below the shell.
 */
@HiltViewModel
class AppRootViewModel @Inject constructor(
    private val sessionManager: SessionManager,
) : ViewModel() {

    val sessionState: StateFlow<SessionState> = sessionManager.state

    private val _unlockError = MutableStateFlow<String?>(null)
    val unlockError: StateFlow<String?> = _unlockError.asStateFlow()

    private val _isUnlocking = MutableStateFlow(false)
    val isUnlocking: StateFlow<Boolean> = _isUnlocking.asStateFlow()

    init {
        viewModelScope.launch { sessionManager.restore() }
    }

    /** Biometric prompt succeeded: open the saved session (rotates tokens). */
    fun onBiometricSuccess() {
        _isUnlocking.value = true
        viewModelScope.launch {
            val error = sessionManager.unlock()
            _isUnlocking.value = false
            if (error != null) {
                _unlockError.value = error
                // A server refusal already moved the state to SignedOut; a
                // network failure stays Locked so the operator can retry.
                if (sessionManager.state.value is SessionState.Locked) {
                    _unlockError.value = error
                }
            } else {
                _unlockError.value = null
            }
        }
    }

    fun onBiometricFailed(message: String) {
        _unlockError.value = message
    }

    fun onUsePasswordInstead() {
        viewModelScope.launch {
            sessionManager.discardSavedSession()
            _unlockError.value = null
        }
    }

    fun signInAgainMessage(): String = AuthErrorMessages.SESSION_ENDED
}
