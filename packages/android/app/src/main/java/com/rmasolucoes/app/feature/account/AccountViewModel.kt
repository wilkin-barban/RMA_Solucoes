package com.rmasolucoes.app.feature.account

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.core.network.AccountErrorMessages
import com.rmasolucoes.app.core.network.AccountGateway
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.GuideApiException
import com.rmasolucoes.app.core.network.GuideGateway
import com.rmasolucoes.app.core.network.DeviceKeyDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MfaEnableResultDto
import com.rmasolucoes.app.core.network.PasswordRecoveryErrorMessages
import com.rmasolucoes.app.core.network.PasswordRecoveryGateway
import com.rmasolucoes.app.data.recovery.DeviceKeyIdStore
import com.rmasolucoes.app.data.recovery.DeviceKeyManager
import com.rmasolucoes.app.data.recovery.DeviceResetPayload
import com.rmasolucoes.app.di.DeviceName
import com.rmasolucoes.app.core.network.MfaProofDto
import com.rmasolucoes.app.core.network.MfaSetupDto
import com.rmasolucoes.app.core.network.ProfileUpdateDto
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
    // Minha Conta completa (Fase 2, increment 6): profile + 2FA management.
    val showProfileForm: Boolean = false,
    val isSavingProfile: Boolean = false,
    val profileError: String? = null,
    /** The e-mail changed: every session was revoked; re-login comes next. */
    val profileRequiresRelogin: Boolean = false,
    /** The 2FA setup in progress: the secret the operator types into the authenticator. */
    val mfaSetup: MfaSetupDto? = null,
    val isMfaBusy: Boolean = false,
    /** A failed profile/2FA action inside its own form: one panel, never stacked. */
    val mfaError: String? = null,
    val showRegenerateForm: Boolean = false,
    val showDisableForm: Boolean = false,
    /** The one-time recovery codes on screen (from enable or regeneration). */
    val recoveryCodes: RecoveryCodesState? = null,
    val recoveryConfirmError: String? = null,
    /** 2FA was disabled: every session was revoked; re-login comes next. */
    val mfaDisabled: Boolean = false,
    /** The Guia de primeiros passos download (moved here from Parâmetros in the remediation). */
    val isDownloadingGuide: Boolean = false,
    /** The downloaded guide PDF, waiting for the screen to hand it to the share sheet. */
    val guidePdf: ByteArray? = null,
    val guideError: String? = null,
    // Recuperación de senha, vía A (clave de dispositivo con biometría).
    /** Las claves activas de la cuenta, según el servidor. */
    val deviceKeys: List<DeviceKeyDto> = emptyList(),
    /** La clave de ESTE celular, si sigue activa y el Keystore guarda su par. */
    val thisDeviceKey: DeviceKeyDto? = null,
    val isDeviceKeyBusy: Boolean = false,
    val deviceKeyError: String? = null,
    val showDeviceResetForm: Boolean = false,
    val showDeviceRevokeForm: Boolean = false,
    val isDeviceResetBusy: Boolean = false,
    val deviceResetError: String? = null,
    /** El desafío ya pedido, esperando la firma biométrica en la pantalla. */
    val pendingDeviceSignature: PendingDeviceSignature? = null,
    /** La senha se redefinió por biometría y la sesión nueva ya entró. */
    val deviceResetDone: Boolean = false,
)

/**
 * Un desafío de la vía A listo para firmar: la pantalla envuelve
 * [signature] en el CryptoObject del BiometricPrompt y, al autenticar,
 * firma [payload] (la cadena exacta fijada por el backend) con ella.
 * [id] hace único cada pedido para que la pantalla lance un prompt por
 * desafío, nunca dos por el mismo estado.
 */
data class PendingDeviceSignature(
    val id: Long,
    val signature: java.security.Signature,
    val payload: String,
)

/**
 * The recovery codes the operator must save now — they are shown once.
 * [confirmationToken] is set only for a regenerated batch: the new codes
 * take effect when the operator confirms them; for a fresh activation
 * ([fromEnable]) the codes are already live and the only way out is the
 * re-login the server imposed by revoking every session.
 */
data class RecoveryCodesState(
    val codes: List<String>,
    val confirmationToken: String? = null,
    val fromEnable: Boolean = false,
)

/**
 * Minha Conta: who is signed in, the profile save (Fase 2, increment 6 —
 * name and e-mail, with the current password demanded when the e-mail
 * changes and every session revoked by that change), the account's live
 * sessions by application (Fase 0.2) with remote revoke — the endpoint
 * the backend really exposes, including its honest partial answer —,
 * the password change through the real flow (which revokes every
 * session, this one included), the full 2FA management the web panel
 * offers (setup, enable with its one-time recovery codes, regeneration
 * with its confirmation, and disable — enable and disable also revoke
 * every session), the biometric gate switch, the installed version
 * with its update check, and sign-out. Nothing the backend does not
 * expose is promised here.
 */
@HiltViewModel
class AccountViewModel @Inject constructor(
    private val gateway: AccountGateway,
    private val sessionManager: SessionManager,
    val updateManager: AppUpdateManager,
    private val guideGateway: GuideGateway,
    private val recoveryGateway: PasswordRecoveryGateway,
    private val deviceKeyManager: DeviceKeyManager,
    private val deviceKeyIdStore: DeviceKeyIdStore,
    @DeviceName private val deviceName: String,
) : ViewModel() {

    /** El reset de la vía A en curso, entre el desafío y la confirmación. */
    private var pendingReset: PendingReset? = null

    private data class PendingReset(val keyId: String, val nonce: String, val newPassword: String)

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
                refreshDeviceKeys(me.id)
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

    // -- Profile (Fase 2, increment 6) -------------------------------------

    fun openProfileForm() {
        _uiState.update { it.copy(showProfileForm = true, profileError = null) }
    }

    fun closeProfileForm() {
        _uiState.update { it.copy(showProfileForm = false, profileError = null) }
    }

    fun saveProfile(name: String, email: String, currentPassword: String) {
        val me = _uiState.value.me ?: return
        val problem = AccountPresentation.profileProblem(name, email, me.email, currentPassword)
        if (problem != null) {
            _uiState.update { it.copy(profileError = problem) }
            return
        }
        val emailChanged = email.trim().lowercase() != me.email.trim().lowercase()
        viewModelScope.launch {
            _uiState.update { it.copy(isSavingProfile = true, profileError = null) }
            try {
                val result = gateway.updateProfile(
                    sessionManager.validAccessToken(),
                    ProfileUpdateDto(
                        name = name.trim(),
                        email = email.trim(),
                        currentPassword = if (emailChanged) currentPassword else null,
                    ),
                )
                if (result.sessionsRevoked) {
                    // The e-mail is the login: every session died with the
                    // old one, this device included (the web logs out too).
                    _uiState.update {
                        it.copy(isSavingProfile = false, showProfileForm = false, profileRequiresRelogin = true)
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            isSavingProfile = false,
                            showProfileForm = false,
                            me = it.me?.copy(name = result.name, email = result.email),
                            notice = "Seus dados foram atualizados.",
                        )
                    }
                }
            } catch (error: ApiException) {
                _uiState.update {
                    it.copy(
                        isSavingProfile = false,
                        profileError = if (error.httpStatus == 401) {
                            AuthErrorMessages.SESSION_ENDED
                        } else {
                            AccountErrorMessages.forCode(error.code)
                        },
                    )
                }
            } catch (error: Exception) {
                _uiState.update { it.copy(isSavingProfile = false, profileError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    /** The operator read the e-mail-changed notice: end the local session. */
    fun acknowledgeProfileRelogin() {
        viewModelScope.launch { sessionManager.logout() }
    }

    // -- Verificação em duas etapas (Fase 2, increment 6) ------------------

    fun startMfaSetup() {
        viewModelScope.launch {
            _uiState.update { it.copy(isMfaBusy = true, mfaError = null) }
            try {
                val setup = gateway.mfaSetup(sessionManager.validAccessToken())
                _uiState.update { it.copy(isMfaBusy = false, mfaSetup = setup) }
            } catch (error: ApiException) {
                _uiState.update {
                    it.copy(isMfaBusy = false, mfaError = mfaMessage(error))
                }
            } catch (error: Exception) {
                _uiState.update { it.copy(isMfaBusy = false, mfaError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun cancelMfaSetup() {
        _uiState.update { it.copy(mfaSetup = null, mfaError = null) }
    }

    fun confirmMfaEnable(code: String) {
        val problem = AccountPresentation.mfaCodeProblem(code)
        if (problem != null) {
            _uiState.update { it.copy(mfaError = problem) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isMfaBusy = true, mfaError = null) }
            try {
                val result: MfaEnableResultDto =
                    gateway.mfaEnable(sessionManager.validAccessToken(), code.trim())
                // 2FA is on and every session was revoked: the codes on
                // screen are the only copy, and the way out is the
                // re-login — exactly the web panel's «Já salvei, sair».
                _uiState.update {
                    it.copy(
                        isMfaBusy = false,
                        mfaSetup = null,
                        me = it.me?.copy(mfaEnabled = true),
                        recoveryCodes = RecoveryCodesState(
                            codes = result.recoveryCodes,
                            fromEnable = true,
                        ),
                    )
                }
            } catch (error: ApiException) {
                _uiState.update { it.copy(isMfaBusy = false, mfaError = mfaMessage(error)) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isMfaBusy = false, mfaError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    /** The operator saved the activation codes: end the local session. */
    fun acknowledgeMfaEnabled() {
        viewModelScope.launch { sessionManager.logout() }
    }

    fun openRegenerateForm() {
        _uiState.update { it.copy(showRegenerateForm = true, showDisableForm = false, mfaError = null) }
    }

    fun closeRegenerateForm() {
        _uiState.update { it.copy(showRegenerateForm = false, mfaError = null) }
    }

    fun regenerateRecoveryCodes(password: String, code: String) {
        val problem = AccountPresentation.mfaProofProblem(password, code)
        if (problem != null) {
            _uiState.update { it.copy(mfaError = problem) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isMfaBusy = true, mfaError = null) }
            try {
                val result = gateway.mfaRecoveryCodes(
                    sessionManager.validAccessToken(),
                    MfaProofDto(password = password, code = code.trim()),
                )
                _uiState.update {
                    it.copy(
                        isMfaBusy = false,
                        showRegenerateForm = false,
                        recoveryCodes = RecoveryCodesState(
                            codes = result.recoveryCodes,
                            confirmationToken = result.confirmationToken,
                        ),
                    )
                }
            } catch (error: ApiException) {
                _uiState.update { it.copy(isMfaBusy = false, mfaError = mfaMessage(error)) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isMfaBusy = false, mfaError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun confirmRecoveryCodes() {
        val codes = _uiState.value.recoveryCodes ?: return
        val token = codes.confirmationToken ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isMfaBusy = true, recoveryConfirmError = null) }
            try {
                gateway.mfaConfirmRecoveryCodes(sessionManager.validAccessToken(), token)
                _uiState.update {
                    it.copy(
                        isMfaBusy = false,
                        recoveryCodes = null,
                        notice = "Códigos de recuperação confirmados. Os códigos anteriores não valem mais.",
                    )
                }
            } catch (error: ApiException) {
                _uiState.update {
                    it.copy(isMfaBusy = false, recoveryConfirmError = mfaMessage(error))
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(isMfaBusy = false, recoveryConfirmError = AuthErrorMessages.UNKNOWN)
                }
            }
        }
    }

    /** Throws the unconfirmed batch away: the previous codes stay valid. */
    fun discardRecoveryCodes() {
        _uiState.update { it.copy(recoveryCodes = null, recoveryConfirmError = null) }
    }

    fun openDisableForm() {
        _uiState.update { it.copy(showDisableForm = true, showRegenerateForm = false, mfaError = null) }
    }

    fun closeDisableForm() {
        _uiState.update { it.copy(showDisableForm = false, mfaError = null) }
    }

    fun disableMfa(password: String, code: String) {
        val problem = AccountPresentation.mfaProofProblem(password, code)
        if (problem != null) {
            _uiState.update { it.copy(mfaError = problem) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isMfaBusy = true, mfaError = null) }
            try {
                gateway.mfaDisable(
                    sessionManager.validAccessToken(),
                    MfaProofDto(password = password, code = code.trim()),
                )
                _uiState.update {
                    it.copy(
                        isMfaBusy = false,
                        showDisableForm = false,
                        me = it.me?.copy(mfaEnabled = false),
                        mfaDisabled = true,
                    )
                }
            } catch (error: ApiException) {
                _uiState.update { it.copy(isMfaBusy = false, mfaError = mfaMessage(error)) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isMfaBusy = false, mfaError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    /** The operator read the 2FA-disabled notice: end the local session. */
    fun acknowledgeMfaDisabled() {
        viewModelScope.launch { sessionManager.logout() }
    }

    private fun mfaMessage(error: ApiException): String =
        if (error.httpStatus == 401) {
            AuthErrorMessages.SESSION_ENDED
        } else {
            error.serverMessage?.takeIf { error.httpStatus == 429 && it.isNotBlank() }
                ?: AccountErrorMessages.forCode(error.code)
        }

    // -- Recuperación de senha, vía A: clave de dispositivo ----------------

    /**
     * Cruza tres fuentes para saber si ESTE celular está autorizado: el id
     * guardado localmente, la lista viva del servidor y el par presente en
     * el Keystore. Si el servidor ya no conoce el id guardado (revocado en
     * otro lado), el rastro local se limpia; el par huérfano se sustituye
     * al autorizar de nuevo, porque el servidor no acepta dos veces la
     * misma clave pública.
     */
    private suspend fun refreshDeviceKeys(userId: String) {
        try {
            val keys = recoveryGateway.deviceKeys(sessionManager.validAccessToken())
            val storedId = deviceKeyIdStore.registeredKeyId(userId)
            val mine = keys.firstOrNull { it.id == storedId }
                ?.takeIf { deviceKeyManager.hasKey(userId) }
            if (storedId != null && mine == null) {
                deviceKeyIdStore.clearKeyId(userId)
            }
            _uiState.update { it.copy(deviceKeys = keys, thisDeviceKey = mine) }
        } catch (error: Exception) {
            // La sección de recuperación muestra su propio error sin
            // tumbar el resto de Minha Conta, que ya cargó.
            if (error is ApiException && error.httpStatus == 401) {
                showError(AuthErrorMessages.SESSION_ENDED)
            }
        }
    }

    /**
     * Autoriza este celular: par nuevo en el Keystore (si quedaba un par
     * anterior sin registrar, se sustituye: su pública ya no puede
     * registrarse dos veces) y registro de la pública con el modelo del
     * dispositivo como etiqueta — el mismo nombre que declara el login.
     */
    fun enrollDeviceKey() {
        val me = _uiState.value.me ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isDeviceKeyBusy = true, deviceKeyError = null) }
            try {
                if (deviceKeyManager.hasKey(me.id)) {
                    deviceKeyManager.deleteKey(me.id)
                }
                val publicKey = deviceKeyManager.createKeyPair(me.id)
                val label = deviceName.take(120)
                val registered = recoveryGateway.registerDeviceKey(
                    sessionManager.validAccessToken(), publicKey, label,
                )
                deviceKeyIdStore.saveKeyId(me.id, registered.id)
                _uiState.update {
                    it.copy(
                        isDeviceKeyBusy = false,
                        notice = "Este celular está autorizado para recuperar a senha com a biometria.",
                    )
                }
                refreshDeviceKeys(me.id)
            } catch (error: ApiException) {
                // Sin registro no hay autorización: el par local no queda.
                deviceKeyManager.deleteKey(me.id)
                _uiState.update {
                    it.copy(
                        isDeviceKeyBusy = false,
                        deviceKeyError = PasswordRecoveryErrorMessages.of(error),
                    )
                }
            } catch (error: Exception) {
                deviceKeyManager.deleteKey(me.id)
                _uiState.update {
                    it.copy(isDeviceKeyBusy = false, deviceKeyError = AuthErrorMessages.UNKNOWN)
                }
            }
        }
    }

    fun openDeviceRevokeForm() {
        _uiState.update { it.copy(showDeviceRevokeForm = true, deviceKeyError = null) }
    }

    fun closeDeviceRevokeForm() {
        _uiState.update { it.copy(showDeviceRevokeForm = false, deviceKeyError = null) }
    }

    /** Revoca la autorización de este celular; el servidor pide la senha actual. */
    fun revokeDeviceKey(currentPassword: String) {
        val me = _uiState.value.me ?: return
        val key = _uiState.value.thisDeviceKey ?: return
        if (currentPassword.isEmpty()) {
            _uiState.update { it.copy(deviceKeyError = "Informe a senha atual.") }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isDeviceKeyBusy = true, deviceKeyError = null) }
            try {
                recoveryGateway.revokeDeviceKey(
                    sessionManager.validAccessToken(), key.id, currentPassword,
                )
                deviceKeyManager.deleteKey(me.id)
                deviceKeyIdStore.clearKeyId(me.id)
                _uiState.update {
                    it.copy(
                        isDeviceKeyBusy = false,
                        showDeviceRevokeForm = false,
                        thisDeviceKey = null,
                        notice = "A autorização deste celular foi revogada.",
                    )
                }
                refreshDeviceKeys(me.id)
            } catch (error: ApiException) {
                _uiState.update {
                    it.copy(
                        isDeviceKeyBusy = false,
                        deviceKeyError = PasswordRecoveryErrorMessages.of(error),
                    )
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(isDeviceKeyBusy = false, deviceKeyError = AuthErrorMessages.UNKNOWN)
                }
            }
        }
    }

    fun openDeviceResetForm() {
        _uiState.update { it.copy(showDeviceResetForm = true, deviceResetError = null) }
    }

    fun closeDeviceResetForm() {
        if (_uiState.value.isDeviceResetBusy) return
        pendingReset = null
        _uiState.update {
            it.copy(showDeviceResetForm = false, deviceResetError = null, pendingDeviceSignature = null)
        }
    }

    /**
     * Paso 1 del reset por biometría: valida la nova senha, pide el
     * desafío y deja el [Signature] del Keystore listo en el estado; la
     * pantalla lo envuelve en el BiometricPrompt y devuelve la firma.
     */
    fun prepareDeviceReset(newPassword: String, confirmation: String) {
        val me = _uiState.value.me ?: return
        val key = _uiState.value.thisDeviceKey ?: run {
            _uiState.update {
                it.copy(
                    deviceResetError = "Este celular não está autorizado. Autorize este " +
                        "celular primeiro ou use «Esqueci minha senha» na tela de entrada.",
                )
            }
            return
        }
        val problem = AccountPresentation.newPasswordProblem(newPassword, confirmation)
        if (problem != null) {
            _uiState.update { it.copy(deviceResetError = problem) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isDeviceResetBusy = true, deviceResetError = null) }
            try {
                val challenge = recoveryGateway.deviceResetChallenge(
                    sessionManager.validAccessToken(), key.id,
                )
                val signature = deviceKeyManager.newSignature(me.id) ?: run {
                    _uiState.update {
                        it.copy(
                            isDeviceResetBusy = false,
                            deviceResetError = "A chave deste celular não está mais disponível. " +
                                "Revogue a autorização e autorize o celular novamente.",
                        )
                    }
                    return@launch
                }
                pendingReset = PendingReset(key.id, challenge.nonce, newPassword)
                _uiState.update {
                    it.copy(
                        pendingDeviceSignature = PendingDeviceSignature(
                            id = System.nanoTime(),
                            signature = signature,
                            payload = DeviceResetPayload.build(
                                userId = me.id,
                                keyId = key.id,
                                nonce = challenge.nonce,
                                newPassword = newPassword,
                            ),
                        ),
                    )
                }
            } catch (error: ApiException) {
                _uiState.update {
                    it.copy(
                        isDeviceResetBusy = false,
                        deviceResetError = PasswordRecoveryErrorMessages.of(error),
                    )
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(isDeviceResetBusy = false, deviceResetError = AuthErrorMessages.UNKNOWN)
                }
            }
        }
    }

    /** La biometría no llegó a firmar (cancelación o error del prompt). */
    fun onDeviceSignatureFailed(message: String?) {
        pendingReset = null
        _uiState.update {
            it.copy(
                isDeviceResetBusy = false,
                pendingDeviceSignature = null,
                deviceResetError = message,
            )
        }
    }

    /** Paso 2: la firma DER en base64 va al confirm y la sesión nueva entra. */
    fun onDeviceSignatureReady(signatureBase64: String) {
        val pending = pendingReset ?: return
        pendingReset = null
        viewModelScope.launch {
            _uiState.update { it.copy(pendingDeviceSignature = null) }
            try {
                val response = recoveryGateway.deviceResetConfirm(
                    accessToken = sessionManager.validAccessToken(),
                    keyId = pending.keyId,
                    nonce = pending.nonce,
                    signature = signatureBase64,
                    newPassword = pending.newPassword,
                    deviceName = deviceName,
                )
                if (sessionManager.adoptPasswordResetSession(response)) {
                    _uiState.update {
                        it.copy(
                            isDeviceResetBusy = false,
                            showDeviceResetForm = false,
                            deviceResetDone = true,
                        )
                    }
                    load()
                } else {
                    _uiState.update {
                        it.copy(isDeviceResetBusy = false, deviceResetError = AuthErrorMessages.UNKNOWN)
                    }
                }
            } catch (error: ApiException) {
                _uiState.update {
                    it.copy(
                        isDeviceResetBusy = false,
                        deviceResetError = PasswordRecoveryErrorMessages.of(error),
                    )
                }
                if (error.httpStatus == 401 && error.code != "invalid_device_reset") {
                    showError(AuthErrorMessages.SESSION_ENDED)
                }
                if (error.code == "device_key_not_found") {
                    _uiState.value.me?.let { refreshDeviceKeys(it.id) }
                }
            } catch (error: Exception) {
                _uiState.update {
                    it.copy(isDeviceResetBusy = false, deviceResetError = AuthErrorMessages.UNKNOWN)
                }
            }
        }
    }

    fun consumeDeviceResetDone() {
        _uiState.update { it.copy(deviceResetDone = false) }
    }

    /** The operator read the password-changed notice: end the local session. */
    fun acknowledgePasswordChanged() {
        viewModelScope.launch { sessionManager.logout() }
    }

    fun consumeNotice() {
        _uiState.update { it.copy(notice = null) }
    }

    /** The guide PDF of Suporte, for reading or sharing (read-only). */
    fun downloadGuide() {
        if (_uiState.value.isDownloadingGuide) return
        viewModelScope.launch {
            _uiState.update { it.copy(isDownloadingGuide = true, guideError = null) }
            try {
                val bytes = guideGateway.guidePdf(sessionManager.validAccessToken())
                _uiState.update { it.copy(isDownloadingGuide = false, guidePdf = bytes) }
            } catch (error: GuideApiException) {
                _uiState.update { it.copy(isDownloadingGuide = false, guideError = error.userMessage) }
            } catch (error: NetworkException) {
                _uiState.update { it.copy(isDownloadingGuide = false, guideError = error.userMessage) }
            } catch (error: Exception) {
                _uiState.update { it.copy(isDownloadingGuide = false, guideError = AuthErrorMessages.UNKNOWN) }
            }
        }
    }

    fun reportGuideShareFailure() {
        _uiState.update {
            it.copy(guideError = "Não foi possível salvar ou compartilhar o guia no aparelho.")
        }
    }

    fun consumeGuide() {
        _uiState.update { it.copy(guidePdf = null) }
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
