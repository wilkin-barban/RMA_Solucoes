package com.rmasolucoes.app.data.session

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.AuthUserDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Audit M-A1, the wiring: [SessionCleanup] runs on every way a session
 * ends — deliberate sign-out, the lock-screen escape, a refresh the
 * server refuses at unlock or mid-flight (expiry/revocation) — and on no
 * way that keeps the session alive. The Minha Conta flows that end the
 * session after a password or MFA change all funnel through
 * [SessionManager.logout], so that one case covers them.
 */
class SessionManagerCleanupTest {

    private class FakeStore : SessionStore {
        var saved: StoredSession? = null
        override suspend fun load(): StoredSession? = saved
        override suspend fun save(session: StoredSession) { saved = session }
        override suspend fun clear() { saved = null }
        override suspend fun hasSession(): Boolean = saved != null
    }

    private class FakeGateway : AuthGateway {
        var loginResponse: AuthResponseDto? = null
        var refreshResponse: AuthResponseDto? = null
        var refreshError: Exception? = null
        var logoutCalls = 0

        override suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto =
            loginResponse!!

        override suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            loginResponse!!

        override suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            loginResponse!!

        override suspend fun refresh(refreshToken: String): AuthResponseDto {
            refreshError?.let { throw it }
            return refreshResponse!!
        }

        override suspend fun logout(refreshToken: String) { logoutCalls++ }

        override suspend fun me(accessToken: String): MeDto = throw UnsupportedOperationException()
    }

    private class RecordingCleanup : SessionCleanup {
        var calls = 0
        override suspend fun clearBusinessData() { calls++ }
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

    private fun manager(
        gateway: FakeGateway,
        store: FakeStore,
        cleanup: RecordingCleanup,
        gate: BiometricGate = BiometricGate.AlwaysEnabled,
    ): SessionManager =
        SessionManager(
            gateway, store, deviceName = "Pixel 8",
            biometricGate = gate, sessionCleanup = cleanup,
        ).apply { nowEpochSec = { 1_000L } }

    @Test
    fun `sign-out empties the business caches`() = runTest {
        val gateway = FakeGateway().apply { loginResponse = response("a", "r") }
        val store = FakeStore()
        val cleanup = RecordingCleanup()
        val manager = manager(gateway, store, cleanup)
        manager.login("op@example.com", "secret")
        assertTrue(manager.state.value is SessionState.Active)

        manager.logout()

        assertEquals(1, gateway.logoutCalls)
        assertEquals(1, cleanup.calls)
        assertNull(store.saved)
        assertTrue(manager.state.value is SessionState.SignedOut)
    }

    @Test
    fun `the lock-screen escape empties the business caches`() = runTest {
        val gateway = FakeGateway()
        val store = FakeStore().apply { saved = stored("a", "r", 2_000) }
        val cleanup = RecordingCleanup()
        val manager = manager(gateway, store, cleanup)

        manager.discardSavedSession()

        assertEquals(1, gateway.logoutCalls)
        assertEquals(1, cleanup.calls)
        assertNull(store.saved)
    }

    @Test
    fun `a refresh refused at unlock empties the business caches`() = runTest {
        val gateway = FakeGateway().apply { refreshError = ApiException(401, "session_expired") }
        val store = FakeStore().apply { saved = stored("a", "r", 2_000) }
        val cleanup = RecordingCleanup()
        val manager = manager(gateway, store, cleanup)

        val error = manager.unlock()

        assertNotNull(error)
        assertEquals(1, cleanup.calls)
        assertNull(store.saved)
        assertTrue(manager.state.value is SessionState.SignedOut)
    }

    @Test
    fun `a refresh refused mid-flight empties the business caches`() = runTest {
        val gateway = FakeGateway().apply { refreshError = ApiException(401, "session_expired") }
        val store = FakeStore().apply { saved = stored("a", "r", 2_000) }
        val cleanup = RecordingCleanup()
        val manager = manager(gateway, store, cleanup)

        val thrown = runCatching { manager.forceRefresh() }.exceptionOrNull()

        assertTrue(thrown is ApiException)
        assertEquals(1, cleanup.calls)
        assertNull(store.saved)
        assertTrue(manager.state.value is SessionState.SignedOut)
    }

    @Test
    fun `a network failure at unlock keeps the session and the caches`() = runTest {
        val gateway = FakeGateway().apply { refreshError = NetworkException() }
        val store = FakeStore().apply { saved = stored("a", "r", 2_000) }
        val cleanup = RecordingCleanup()
        val manager = manager(gateway, store, cleanup)

        val error = manager.unlock()

        assertNotNull(error)
        assertEquals(0, cleanup.calls)
        assertNotNull(store.saved)
    }

    @Test
    fun `sign-in and the biometric lock do not touch the caches`() = runTest {
        val gateway = FakeGateway().apply { loginResponse = response("a", "r") }
        val store = FakeStore().apply { saved = stored("a", "r", 2_000) }
        val cleanup = RecordingCleanup()
        val manager = manager(gateway, store, cleanup)

        manager.restore()
        assertTrue(manager.state.value is SessionState.Locked)
        assertEquals(0, cleanup.calls)

        val fresh = manager(FakeGateway().apply { loginResponse = response("a2", "r2") }, FakeStore(), cleanup)
        fresh.login("op@example.com", "secret")
        assertTrue(fresh.state.value is SessionState.Active)
        assertEquals(0, cleanup.calls)
    }
}
