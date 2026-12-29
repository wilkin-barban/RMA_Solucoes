package com.rmasolucoes.app.feature.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PasswordRecoveryErrorMessages
import com.rmasolucoes.app.core.network.PasswordRecoveryGateway
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.di.DeviceName
import com.rmasolucoes.app.feature.account.AccountPresentation
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class PasswordRecoveryStep { Verify, NewPassword }

data class PasswordRecoveryUiState(
    val step: PasswordRecoveryStep = PasswordRecoveryStep.Verify,
    val email: String = "",
    val code: String = "",
    val emailError: String? = null,
    val codeError: String? = null,
    val newPasswordError: String? = null,
    val errorMessage: String? = null,
    val isLoading: Boolean = false,
)

/**
 * «Esqueci minha senha» (vía B, pública): e-mail + código de verificação
 * em duas etapas (TOTP) ou código de recuperação → el servidor emite un
 * token intermedio de 10 minutos → nova senha → el par de tokens fresco
 * entra por [SessionManager.adoptPasswordResetSession] y el operario
 * queda dentro, igual que tras un login.
 *
 * El token intermedio vive solo en memoria de este ViewModel: nunca se
 * persiste, y un 401 del canje (`invalid_reset_token`) devuelve al primer
 * paso porque el pedido expiró o ya no vale.
 */
@HiltViewModel
class PasswordRecoveryViewModel @Inject constructor(
    private val gateway: PasswordRecoveryGateway,
    private val sessionManager: SessionManager,
    @DeviceName private val deviceName: String,
) : ViewModel() {

    private val _uiState = MutableStateFlow(PasswordRecoveryUiState())
    val uiState: StateFlow<PasswordRecoveryUiState> = _uiState.asStateFlow()

    /** El token intermedio de la vía B; nunca sale de memoria. */
    private var resetToken: String? = null

    fun onEmailChange(value: String) =
        _uiState.update { it.copy(email = value, emailError = null, errorMessage = null) }

    fun onCodeChange(value: String) =
        _uiState.update { it.copy(code = value, codeError = null, errorMessage = null) }

    fun submitVerify() {
        val state = _uiState.value
        val emailError = when {
            state.email.isBlank() -> "Informe o e-mail."
            !EMAIL_REGEX.matches(state.email.trim()) -> "Informe um e-mail válido."
            else -> null
        }
        val codeError = if (state.code.isBlank()) {
            "Informe o código do aplicativo autenticador ou um código de recuperação."
        } else {
            null
        }
        if (emailError != null || codeError != null) {
            _uiState.update { it.copy(emailError = emailError, codeError = codeError) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            try {
                resetToken = gateway.passwordResetVerify(state.email.trim(), state.code.trim())
                _uiState.update {
                    it.copy(isLoading = false, step = PasswordRecoveryStep.NewPassword, code = "")
                }
            } catch (error: ApiException) {
                _uiState.update {
                    it.copy(isLoading = false, errorMessage = PasswordRecoveryErrorMessages.of(error))
                }
            } catch (error: NetworkException) {
                _uiState.update { it.copy(isLoading = false, errorMessage = error.userMessage) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun submitNewPassword(newPassword: String, confirmation: String) {
        val problem = AccountPresentation.newPasswordProblem(newPassword, confirmation)
        if (problem != null) {
            _uiState.update { it.copy(newPasswordError = problem) }
            return
        }
        val token = resetToken ?: run {
            _uiState.update {
                it.copy(
                    step = PasswordRecoveryStep.Verify,
                    errorMessage = PasswordRecoveryErrorMessages.forCode("invalid_reset_token"),
                )
            }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null, newPasswordError = null) }
            try {
                val response = gateway.passwordReset(token, newPassword, deviceName)
                if (sessionManager.adoptPasswordResetSession(response)) {
                    resetToken = null
                    // La raíz observa SessionState.Active y sale de aquí.
                    _uiState.update { it.copy(isLoading = false) }
                } else {
                    _uiState.update {
                        it.copy(isLoading = false, errorMessage = AuthErrorMessages.UNKNOWN)
                    }
                }
            } catch (error: ApiException) {
                if (error.httpStatus == 401) {
                    // El pedido expiró (10 min) o dejó de valer: empezar de nuevo.
                    resetToken = null
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            step = PasswordRecoveryStep.Verify,
                            errorMessage = PasswordRecoveryErrorMessages.of(error),
                        )
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            newPasswordError = PasswordRecoveryErrorMessages.of(error),
                        )
                    }
                }
            } catch (error: NetworkException) {
                _uiState.update { it.copy(isLoading = false, errorMessage = error.userMessage) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isLoading = false, errorMessage = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun backToVerify() {
        resetToken = null
        _uiState.update {
            it.copy(step = PasswordRecoveryStep.Verify, errorMessage = null, newPasswordError = null)
        }
    }

    private companion object {
        val EMAIL_REGEX = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    }
}
