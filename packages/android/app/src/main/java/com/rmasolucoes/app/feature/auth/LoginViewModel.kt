package com.rmasolucoes.app.feature.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.data.session.LoginOutcome
import com.rmasolucoes.app.data.session.SessionManager
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class LoginStep { Credentials, Mfa, Recovery }

data class LoginUiState(
    val step: LoginStep = LoginStep.Credentials,
    val email: String = "",
    val password: String = "",
    val code: String = "",
    val recoveryCode: String = "",
    val emailError: String? = null,
    val passwordError: String? = null,
    val codeError: String? = null,
    val recoveryCodeError: String? = null,
    val errorMessage: String? = null,
    val isLoading: Boolean = false,
    /**
     * «Esqueci minha senha» solo existe tras un 429 del login (el mismo
     * disparador que en web): antes de ese bloqueo el enlace no se
     * ofrece, y una vez mostrado queda hasta que la sesión arranca.
     */
    val showForgotPassword: Boolean = false,
)

@HiltViewModel
class LoginViewModel @Inject constructor(
    private val sessionManager: SessionManager,
) : ViewModel() {

    private val _uiState = MutableStateFlow(LoginUiState())
    val uiState: StateFlow<LoginUiState> = _uiState.asStateFlow()

    /** The MFA challenge of the sign-in in progress; never persisted. */
    private var mfaToken: String? = null

    init {
        // Secrets never outlive the session they belong to (audit H-09):
        // when the session ends — sign-out, a revoked family, a password
        // change — the form forgets the password and any typed code, so a
        // later return to this screen never finds stale credentials or a
        // spent MFA code waiting. The e-mail stays: it is an identifier,
        // not a secret, and retyping it helps nobody.
        viewModelScope.launch {
            sessionManager.state.collect { state ->
                if (state is com.rmasolucoes.app.data.session.SessionState.SignedOut) {
                    mfaToken = null
                    _uiState.update {
                        it.copy(
                            step = LoginStep.Credentials,
                            password = "",
                            code = "",
                            recoveryCode = "",
                            passwordError = null,
                            codeError = null,
                            recoveryCodeError = null,
                            isLoading = false,
                            showForgotPassword = false,
                        )
                    }
                }
            }
        }
    }

    fun onEmailChange(value: String) =
        _uiState.update { it.copy(email = value, emailError = null, errorMessage = null) }

    fun onPasswordChange(value: String) =
        _uiState.update { it.copy(password = value, passwordError = null, errorMessage = null) }

    fun onCodeChange(value: String) =
        _uiState.update { it.copy(code = value.filter(Char::isDigit).take(6), codeError = null, errorMessage = null) }

    fun onRecoveryCodeChange(value: String) =
        _uiState.update { it.copy(recoveryCode = value, recoveryCodeError = null, errorMessage = null) }

    fun submitCredentials() {
        val state = _uiState.value
        val emailError = when {
            state.email.isBlank() -> "Informe o e-mail."
            !EMAIL_REGEX.matches(state.email.trim()) -> "Informe um e-mail válido."
            else -> null
        }
        val passwordError = when {
            state.password.isEmpty() -> "Informe a senha."
            state.password.length < 8 -> "A senha tem pelo menos 8 caracteres."
            else -> null
        }
        if (emailError != null || passwordError != null) {
            _uiState.update { it.copy(emailError = emailError, passwordError = passwordError) }
            return
        }
        launch {
            sessionManager.login(state.email.trim(), state.password)
        }
    }

    fun submitMfa() {
        val state = _uiState.value
        if (state.code.length != 6) {
            _uiState.update { it.copy(codeError = "Informe o código de 6 dígitos.") }
            return
        }
        val token = mfaToken ?: return restartWithExpiry()
        launch { sessionManager.completeMfa(token, state.code) }
    }

    fun submitRecovery() {
        val state = _uiState.value
        if (state.recoveryCode.isBlank()) {
            _uiState.update { it.copy(recoveryCodeError = "Informe o código de recuperação.") }
            return
        }
        val token = mfaToken ?: return restartWithExpiry()
        launch { sessionManager.completeRecovery(token, state.recoveryCode.trim()) }
    }

    fun useRecoveryCode() =
        _uiState.update { it.copy(step = LoginStep.Recovery, errorMessage = null, codeError = null) }

    fun backToMfa() =
        _uiState.update { it.copy(step = LoginStep.Mfa, errorMessage = null, recoveryCodeError = null) }

    fun backToCredentials() {
        mfaToken = null
        _uiState.update {
            it.copy(
                step = LoginStep.Credentials,
                code = "",
                recoveryCode = "",
                errorMessage = null,
            )
        }
    }

    private fun restartWithExpiry() {
        mfaToken = null
        _uiState.update {
            it.copy(
                step = LoginStep.Credentials,
                errorMessage = "A verificação expirou. Entre novamente para receber um novo código.",
            )
        }
    }

    private fun launch(call: suspend () -> LoginOutcome) {
        _uiState.update { it.copy(isLoading = true, errorMessage = null) }
        viewModelScope.launch {
            when (val outcome = call()) {
                is LoginOutcome.SignedIn -> {
                    // The root observes SessionState.Active and leaves this
                    // screen; the password and codes have done their job
                    // and are forgotten at once (audit H-09).
                    mfaToken = null
                    _uiState.update {
                        it.copy(isLoading = false, password = "", code = "", recoveryCode = "")
                    }
                }
                is LoginOutcome.MfaRequired -> {
                    mfaToken = outcome.mfaToken
                    _uiState.update {
                        it.copy(step = LoginStep.Mfa, isLoading = false, code = "", errorMessage = null)
                    }
                }
                is LoginOutcome.Failed -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = outcome.message,
                            showForgotPassword = it.showForgotPassword || outcome.rateLimited,
                        )
                    }
                }
            }
        }
    }

    private companion object {
        val EMAIL_REGEX = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    }
}
