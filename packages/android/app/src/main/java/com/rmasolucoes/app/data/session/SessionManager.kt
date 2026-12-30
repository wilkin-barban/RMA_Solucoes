package com.rmasolucoes.app.data.session

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthErrorMessages
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.SessionTokenBridge
import com.rmasolucoes.app.core.network.isMfaChallenge
import com.rmasolucoes.app.core.network.toStoredSession
import com.rmasolucoes.app.di.DeviceName
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import javax.inject.Inject
import javax.inject.Singleton

/** What the root of the app needs to decide which gate to show. */
sealed interface SessionState {
    /** Still reading the encrypted store at startup. */
    data object Loading : SessionState

    /** No saved session: the operator signs in with email and password. */
    data object SignedOut : SessionState

    /** A session is saved on this device and waits for the biometric gate. */
    data object Locked : SessionState

    /** Session open and usable. */
    data class Active(val session: StoredSession) : SessionState
}

sealed interface LoginOutcome {
    data object SignedIn : LoginOutcome
    data class MfaRequired(val mfaToken: String) : LoginOutcome

    /**
     * [rateLimited] marks a 429 of the login: it is the ONLY trigger that
     * reveals the «Esqueci minha senha» entry on the sign-in screen (the
     * same trigger as the web panel).
     */
    data class Failed(val message: String, val rateLimited: Boolean = false) : LoginOutcome
}

/**
 * Owns the session: sign-in (with the MFA and recovery steps), the biometric
 * unlock of the saved session, token rotation and sign-out.
 *
 * The refresh token is rotated by the server on every refresh, so the newest
 * pair is re-encrypted and saved after each rotation; presenting an old one
 * again would be read by the server as reuse and would revoke every session
 * of the account. All refreshes funnel through [refreshLocked] for that
 * reason.
 */
@Singleton
class SessionManager @Inject constructor(
    private val gateway: AuthGateway,
    private val store: SessionStore,
    @DeviceName private val deviceName: String,
    private val biometricGate: BiometricGate = BiometricGate.AlwaysEnabled,
    private val tokenBridge: SessionTokenBridge = SessionTokenBridge(),
    private val sessionCleanup: SessionCleanup = SessionCleanup.None,
) {

    init {
        // The OkHttp authenticator (audit H-01/H-02/H-05) reaches the
        // session through this bridge: it reads the token the session
        // currently holds and, on a 401, asks for the single-flight
        // refresh below. Both handlers run on OkHttp threads, hence the
        // blocking wrappers; the refresh itself stays serialized on
        // [refreshMutex], whichever thread or coroutine asked for it.
        tokenBridge.accessTokenProvider = {
            (_state.value as? SessionState.Active)?.session?.accessToken
                ?: runBlocking { store.load()?.accessToken }
        }
        tokenBridge.refresher = {
            runBlocking { runCatching { forceRefresh() }.getOrNull()?.accessToken }
        }
    }

    /** Clock, replaceable in tests. Not injected: Hilt cannot provide it. */
    internal var nowEpochSec: () -> Long = { System.currentTimeMillis() / 1000 }

    private val _state = MutableStateFlow<SessionState>(SessionState.Loading)
    val state: StateFlow<SessionState> = _state.asStateFlow()

    private val refreshMutex = Mutex()

    /**
     * Startup: a saved session means Locked behind the biometric gate —
     * unless the operator switched that gate off in Minha Conta, in which
     * case the saved session opens directly (a refused refresh still ends
     * it; a network failure leaves it locked so it can be retried).
     *
     * The gate also only exists where it can be passed (audit M-A2): the
     * switch defaults to on, so on a device whose biometrics cannot
     * authenticate at all — no hardware, nothing enrolled — the saved
     * session opens directly too, exactly as if the operator had switched
     * the gate off. It is never left behind a prompt that cannot succeed,
     * whose only exit used to be discarding the session on the server.
     */
    suspend fun restore() {
        if (!store.hasSession()) {
            _state.value = SessionState.SignedOut
            return
        }
        val gateEnabled = biometricGate.isEnabled()
        val gateAvailable = biometricGate.isAvailable()
        if (gateEnabled && gateAvailable) {
            _state.value = SessionState.Locked
            return
        }
        unlock()
        if (_state.value is SessionState.Loading) {
            // The opening refresh could not finish (no network). Behind a
            // passable gate the lock screen is the retry; where the gate
            // was skipped for lack of biometrics that screen would be a
            // trap, so the sign-in form takes over WITHOUT discarding the
            // saved session: the next cold start tries it again, and a
            // fresh sign-in simply replaces it.
            _state.value = if (gateEnabled && !gateAvailable) {
                SessionState.SignedOut
            } else {
                SessionState.Locked
            }
        }
    }

    /** The biometric gate switch of Minha Conta (applies at the next cold start). */
    suspend fun biometricEnabled(): Boolean = biometricGate.isEnabled()

    suspend fun setBiometricEnabled(enabled: Boolean) {
        biometricGate.setEnabled(enabled)
    }

    suspend fun login(email: String, password: String): LoginOutcome =
        finishLogin { gateway.login(email, password, deviceName) }

    suspend fun completeMfa(mfaToken: String, code: String): LoginOutcome =
        finishLogin { gateway.loginMfa(mfaToken, code, deviceName) }

    suspend fun completeRecovery(mfaToken: String, code: String): LoginOutcome =
        finishLogin { gateway.loginRecovery(mfaToken, code, deviceName) }

    private suspend fun finishLogin(call: suspend () -> com.rmasolucoes.app.core.network.AuthResponseDto): LoginOutcome {
        val response = try {
            call()
        } catch (error: ApiException) {
            return LoginOutcome.Failed(error.userMessage, rateLimited = error.httpStatus == 429)
        } catch (error: NetworkException) {
            return LoginOutcome.Failed(error.userMessage)
        }
        if (response.isMfaChallenge) {
            return LoginOutcome.MfaRequired(response.mfaToken!!)
        }
        val session = runCatching { response.toStoredSession() }.getOrNull()
            ?: return LoginOutcome.Failed(AuthErrorMessages.UNKNOWN)
        store.save(session)
        _state.value = SessionState.Active(session)
        return LoginOutcome.SignedIn
    }

    /**
     * Adopta el par de tokens fresco que devuelve una recuperación de
     * senha confirmada (vía A o vía B): el servidor ya revocó todas las
     * sesiones anteriores, así que este par ES la sesión ahora — se
     * guarda cifrado y la app queda dentro, sin pasar por el login.
     *
     * @return false si la respuesta no traía un par completo.
     */
    suspend fun adoptPasswordResetSession(
        response: com.rmasolucoes.app.core.network.AuthResponseDto,
    ): Boolean {
        val session = runCatching { response.toStoredSession() }.getOrNull() ?: return false
        store.save(session)
        _state.value = SessionState.Active(session)
        return true
    }

    /**
     * Biometric gate passed: load the saved session and rotate its refresh
     * token once, proving it is still alive. A refusal from the server ends
     * the local session; a network failure keeps it saved and locked, so the
     * operator can simply try again.
     *
     * @return null on success, or the pt-BR message to show on the lock screen.
     */
    suspend fun unlock(): String? {
        val stored = store.load() ?: run {
            _state.value = SessionState.SignedOut
            return AuthErrorMessages.SESSION_ENDED
        }
        return try {
            val fresh = refreshLocked(stored)
            _state.value = SessionState.Active(fresh)
            null
        } catch (error: ApiException) {
            store.clear()
            _state.value = SessionState.SignedOut
            clearBusinessData()
            error.userMessage
        } catch (error: NetworkException) {
            error.userMessage
        }
    }

    /**
     * A valid access token for an API call, rotating first when the current
     * one is expired or about to be. Throws [ApiException] when the session
     * is over; the caller maps it to the sign-in gate.
     */
    suspend fun validAccessToken(): String {
        val active = (_state.value as? SessionState.Active)?.session
            ?: store.load()
            ?: throw ApiException(401, "unauthorized")
        if (active.accessExpiresAtEpochSec > nowEpochSec() + REFRESH_MARGIN_SEC) {
            return active.accessToken
        }
        val fresh = refreshLocked(active)
        _state.value = SessionState.Active(fresh)
        return fresh.accessToken
    }

    /** Stable identity of the session's operator, used to scope in-memory session data. */
    suspend fun currentOwnerKey(): String? =
        ((_state.value as? SessionState.Active)?.session ?: store.load())?.userId

    /** Identity of the signed-in operator, read from the server (`/auth/me`). */
    suspend fun currentUser(): MeDto {
        try {
            return gateway.me(validAccessToken())
        } catch (error: ApiException) {
            if (error.httpStatus != 401) throw error
            // The access token may have been revoked ahead of its expiry:
            // rotate once and retry before declaring the session over.
            val active = (_state.value as? SessionState.Active)?.session ?: throw error
            val fresh = refreshLocked(active)
            _state.value = SessionState.Active(fresh)
            return gateway.me(fresh.accessToken)
        }
    }

    /**
     * Ends the session on the server (best effort) and on this device.
     * Every deliberate session end funnels through here — the Minha Conta
     * sign-out, a password change, an MFA change — so the business caches
     * are emptied here, once (audit M-A1).
     */
    suspend fun logout() {
        val stored = (_state.value as? SessionState.Active)?.session ?: store.load()
        if (stored != null) {
            gateway.logout(stored.refreshToken)
        }
        store.clear()
        _state.value = SessionState.SignedOut
        clearBusinessData()
    }

    /**
     * The session is over, however it ended: the business caches and the
     * posted notifications leave with it (audit M-A1). Best effort by
     * construction — a cache that fails to clear must never keep the
     * operator signed in against the server's word or their own tap.
     */
    private suspend fun clearBusinessData() {
        runCatching { sessionCleanup.clearBusinessData() }
    }

    /**
     * Lock-screen escape hatch when biometrics are unavailable: revokes the
     * saved session on the server (best effort) and returns to the sign-in
     * form, so the operator is never trapped behind the gate.
     */
    suspend fun discardSavedSession() {
        val stored = store.load()
        if (stored != null) {
            gateway.logout(stored.refreshToken)
        }
        store.clear()
        _state.value = SessionState.SignedOut
        clearBusinessData()
    }

    /**
     * Rotates the session, serialized. Inside the lock the stored session
     * is re-read first: if another path (a concurrent screen, the photo
     * worker, the authenticator) already rotated while this call waited,
     * the stored session is newer than the captured one and is used as-is —
     * presenting the captured refresh token a second time is exactly what
     * the server reads as reuse and answers by revoking the whole family
     * (audit H-02).
     */
    private suspend fun refreshLocked(captured: StoredSession): StoredSession =
        refreshMutex.withLock {
            val latest = store.load()
            if (latest != null && latest.refreshToken != captured.refreshToken) {
                return@withLock latest
            }
            val base = latest ?: captured
            val response = gateway.refresh(base.refreshToken)
            // A refresh answer is a session for the same operator; keep the
            // identity fields if a build ever omits them.
            val fresh = runCatching { response.toStoredSession() }.getOrElse {
                base.copy(
                    accessToken = response.accessToken ?: base.accessToken,
                    refreshToken = response.refreshToken ?: base.refreshToken,
                )
            }
            store.save(fresh)
            fresh
        }

    /**
     * The refresh the OkHttp authenticator asks for on a 401: rotates the
     * current session whatever its remaining lifetime, because the server
     * just refused its access token. A refusal of the refresh itself ends
     * the session here — store cleared, state signed out — so no caller
     * needs its own «401 means logout» rule (audit H-05).
     */
    internal suspend fun forceRefresh(): StoredSession {
        val captured = (_state.value as? SessionState.Active)?.session
            ?: store.load()
            ?: throw ApiException(401, "unauthorized")
        return try {
            val fresh = refreshLocked(captured)
            _state.value = SessionState.Active(fresh)
            fresh
        } catch (error: ApiException) {
            store.clear()
            _state.value = SessionState.SignedOut
            clearBusinessData()
            throw error
        }
    }

    private companion object {
        const val REFRESH_MARGIN_SEC = 60L
    }
}
