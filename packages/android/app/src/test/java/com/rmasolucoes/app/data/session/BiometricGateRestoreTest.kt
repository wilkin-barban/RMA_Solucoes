package com.rmasolucoes.app.data.session

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.AuthUserDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The Minha Conta biometric switch (Fase 1, increment 6): with the gate
 * off, a saved session opens directly at startup; with it on, the classic
 * Locked gate of decision 5A is untouched.
 *
 * Audit M-A2 adds the availability half: the switch defaults to on, so on
 * a device whose biometrics cannot authenticate at all the gate must not
 * be applied either — the saved session opens directly, and a network
 * failure on that path falls back to the sign-in form without discarding
 * the saved session.
 */
class BiometricGateRestoreTest {

    private class FakeStore(var saved: StoredSession?) : SessionStore {
        override suspend fun load(): StoredSession? = saved
        override suspend fun save(session: StoredSession) { saved = session }
        override suspend fun clear() { saved = null }
        override suspend fun hasSession(): Boolean = saved != null
    }

    private class FakeGateway : AuthGateway {
        var refreshResponse: AuthResponseDto? = null
        var refreshError: Exception? = null
        override suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun refresh(refreshToken: String): AuthResponseDto {
            refreshError?.let { throw it }
            return refreshResponse!!
        }
        override suspend fun logout(refreshToken: String) = Unit
        override suspend fun me(accessToken: String): MeDto = throw UnsupportedOperationException()
    }

    private class FakeGate(
        private val enabled: Boolean,
        private val available: Boolean = true,
    ) : BiometricGate {
        var stored: Boolean = enabled
        override suspend fun isEnabled(): Boolean = stored
        override suspend fun setEnabled(enabled: Boolean) { stored = enabled }
        override fun isAvailable(): Boolean = available
    }

    private fun stored(access: String, refresh: String, accessExp: Long) = StoredSession(
        accessToken = access,
        refreshToken = refresh,
        accessExpiresAtEpochSec = accessExp,
        userId = "u1",
        userName = "Ronaldo",
        userEmail = "op@example.com",
        mfaEnabled = false,
        sessionExpiresAt = "2026-12-19T20:00:00.000Z",
    )

    private fun response(access: String, refresh: String) = AuthResponseDto(
        accessToken = access,
        refreshToken = refresh,
        user = AuthUserDto(id = "u1", name = "Ronaldo", email = "op@example.com", mfaEnabled = false),
        sessionExpiresAt = "2026-12-19T20:00:00.000Z",
    )

    @Test
    fun `gate off opens the saved session directly`() = runTest {
        val store = FakeStore(stored("a", "r", 2_000))
        val gateway = FakeGateway().apply { refreshResponse = response("a2", "r2") }
        val manager = SessionManager(gateway, store, deviceName = "Pixel 8", biometricGate = FakeGate(false))
            .apply { nowEpochSec = { 1_000L } }

        manager.restore()

        assertEquals(true, manager.state.value is SessionState.Active)
        assertEquals("r2", store.saved?.refreshToken)
    }

    @Test
    fun `gate on keeps the lock`() = runTest {
        val store = FakeStore(stored("a", "r", 2_000))
        val manager = SessionManager(
            FakeGateway(), store, deviceName = "Pixel 8", biometricGate = FakeGate(true),
        ).apply { nowEpochSec = { 1_000L } }

        manager.restore()

        assertEquals(SessionState.Locked, manager.state.value)
    }

    @Test
    fun `gate on but biometrics unavailable opens the saved session directly`() = runTest {
        val store = FakeStore(stored("a", "r", 2_000))
        val gateway = FakeGateway().apply { refreshResponse = response("a2", "r2") }
        val manager = SessionManager(
            gateway, store, deviceName = "Pixel 8",
            biometricGate = FakeGate(enabled = true, available = false),
        ).apply { nowEpochSec = { 1_000L } }

        manager.restore()

        assertEquals(true, manager.state.value is SessionState.Active)
        assertEquals("r2", store.saved?.refreshToken)
    }

    @Test
    fun `gate on but unavailable and refresh refused lands on the sign-in form`() = runTest {
        val store = FakeStore(stored("a", "r", 2_000))
        val gateway = FakeGateway().apply { refreshError = ApiException(401, "session_expired") }
        val manager = SessionManager(
            gateway, store, deviceName = "Pixel 8",
            biometricGate = FakeGate(enabled = true, available = false),
        ).apply { nowEpochSec = { 1_000L } }

        manager.restore()

        // The server ended this session; the form is its honest next step.
        assertEquals(SessionState.SignedOut, manager.state.value)
        assertEquals(null, store.saved)
    }

    @Test
    fun `gate on but unavailable and no network keeps the saved session`() = runTest {
        val store = FakeStore(stored("a", "r", 2_000))
        val gateway = FakeGateway().apply { refreshError = NetworkException() }
        val manager = SessionManager(
            gateway, store, deviceName = "Pixel 8",
            biometricGate = FakeGate(enabled = true, available = false),
        ).apply { nowEpochSec = { 1_000L } }

        manager.restore()

        // The sign-in form takes over, but the saved session is NOT
        // discarded: nothing about a network failure ends it.
        assertEquals(SessionState.SignedOut, manager.state.value)
        assertEquals("r", store.saved?.refreshToken)

        // And when the network is back, the next cold start opens it.
        gateway.refreshError = null
        gateway.refreshResponse = response("a2", "r2")
        manager.restore()
        assertEquals(true, manager.state.value is SessionState.Active)
        assertEquals("r2", store.saved?.refreshToken)
    }

    @Test
    fun `the switch reads and writes through the manager`() = runTest {
        val gate = FakeGate(true)
        val manager = SessionManager(FakeGateway(), FakeStore(null), deviceName = "Pixel 8", biometricGate = gate)
        assertEquals(true, manager.biometricEnabled())
        manager.setBiometricEnabled(false)
        assertEquals(false, manager.biometricEnabled())
        assertEquals(false, gate.stored)
    }
}
