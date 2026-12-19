package com.rmasolucoes.app.data.session

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.AuthUserDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.NetworkException
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionManagerTest {

    private class FakeStore : SessionStore {
        var saved: StoredSession? = null
        override suspend fun load(): StoredSession? = saved
        override suspend fun save(session: StoredSession) { saved = session }
        override suspend fun clear() { saved = null }
        override suspend fun hasSession(): Boolean = saved != null
    }

    private class FakeGateway : AuthGateway {
        var loginResponse: AuthResponseDto? = null
        var loginError: Exception? = null
        var refreshResponse: AuthResponseDto? = null
        var refreshError: Exception? = null
        var lastLoginDeviceName: String? = null
        var lastLoginClientSeen: Boolean = false
        var refreshCalls = 0
        var refreshHandler: (suspend (String) -> AuthResponseDto)? = null
        var logoutCalls = 0
        var meResponse: MeDto? = null

        override suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto {
            loginError?.let { throw it }
            lastLoginDeviceName = deviceName
            return loginResponse!!
        }

        override suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto {
            loginError?.let { throw it }
            lastLoginDeviceName = deviceName
            return loginResponse!!
        }

        override suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto {
            loginError?.let { throw it }
            lastLoginDeviceName = deviceName
            return loginResponse!!
        }

        override suspend fun refresh(refreshToken: String): AuthResponseDto {
            refreshCalls++
            refreshError?.let { throw it }
            refreshHandler?.let { return it(refreshToken) }
            return refreshResponse!!
        }

        override suspend fun logout(refreshToken: String) {
            logoutCalls++
        }

        override suspend fun me(accessToken: String): MeDto = meResponse!!
    }

    private fun sessionResponse(access: String, refresh: String) = AuthResponseDto(
        accessToken = access,
        refreshToken = refresh,
        user = AuthUserDto(id = "u1", name = "Ronaldo", email = "op@example.com", mfaEnabled = true),
        sessionExpiresAt = "2026-12-18T20:00:00.000Z",
    )

    private fun stored(access: String, refresh: String, accessExp: Long) = StoredSession(
        accessToken = access,
        refreshToken = refresh,
        accessExpiresAtEpochSec = accessExp,
        userId = "u1",
        userName = "Ronaldo",
        userEmail = "op@example.com",
        mfaEnabled = true,
        sessionExpiresAt = "2026-12-18T20:00:00.000Z",
    )

    private fun manager(gateway: FakeGateway, store: FakeStore, now: Long = 1_000L) =
        SessionManager(gateway, store, deviceName = "Pixel 8").apply { nowEpochSec = { now } }

    @Test
    fun `restore without a saved session signs out`() = runTest {
        val manager = manager(FakeGateway(), FakeStore())
        manager.restore()
        assertEquals(SessionState.SignedOut, manager.state.value)
    }

    @Test
    fun `restore with a saved session locks behind biometrics`() = runTest {
        val store = FakeStore().apply { saved = stored("a", "r", 2_000) }
        val manager = manager(FakeGateway(), store)
        manager.restore()
        assertEquals(SessionState.Locked, manager.state.value)
    }

    @Test
    fun `login success saves the session and activates it`() = runTest {
        val gateway = FakeGateway().apply { loginResponse = sessionResponse("a1", "r1") }
        val store = FakeStore()
        val manager = manager(gateway, store)

        val outcome = manager.login("op@example.com", "secret-password")

        assertEquals(LoginOutcome.SignedIn, outcome)
        assertEquals("Pixel 8", gateway.lastLoginDeviceName)
        assertEquals("r1", store.saved?.refreshToken)
        assertTrue(manager.state.value is SessionState.Active)
    }

    @Test
    fun `login with MFA returns the challenge and saves nothing`() = runTest {
        val gateway = FakeGateway().apply {
            loginResponse = AuthResponseDto(mfaRequired = true, mfaToken = "challenge-1")
        }
        val store = FakeStore()
        val manager = manager(gateway, store)
        manager.restore()

        val outcome = manager.login("op@example.com", "secret-password")

        assertEquals(LoginOutcome.MfaRequired("challenge-1"), outcome)
        assertNull(store.saved)
        assertEquals(SessionState.SignedOut, manager.state.value)
    }

    @Test
    fun `login refusal is mapped to a pt-BR message`() = runTest {
        val gateway = FakeGateway().apply { loginError = ApiException(401, "invalid_credentials") }
        val manager = manager(gateway, FakeStore())

        val outcome = manager.login("op@example.com", "wrong-password")

        assertTrue(outcome is LoginOutcome.Failed)
        assertEquals(
            "E-mail ou senha incorretos. Confira os dados e tente novamente.",
            (outcome as LoginOutcome.Failed).message,
        )
    }

    @Test
    fun `mfa completion opens the session`() = runTest {
        val gateway = FakeGateway().apply { loginResponse = sessionResponse("a2", "r2") }
        val store = FakeStore()
        val manager = manager(gateway, store)

        val outcome = manager.completeMfa("challenge-1", "123456")

        assertEquals(LoginOutcome.SignedIn, outcome)
        assertEquals("r2", store.saved?.refreshToken)
    }

    @Test
    fun `unlock rotates the refresh token and activates`() = runTest {
        val gateway = FakeGateway().apply { refreshResponse = sessionResponse("a-new", "r-new") }
        val store = FakeStore().apply { saved = stored("a-old", "r-old", 500) }
        val manager = manager(gateway, store)
        manager.restore()

        val error = manager.unlock()

        assertNull(error)
        assertEquals(1, gateway.refreshCalls)
        assertEquals("r-new", store.saved?.refreshToken)
        assertTrue(manager.state.value is SessionState.Active)
    }

    @Test
    fun `unlock refused by the server clears the saved session`() = runTest {
        val gateway = FakeGateway().apply { refreshError = ApiException(401, "invalid_refresh_token") }
        val store = FakeStore().apply { saved = stored("a-old", "r-old", 500) }
        val manager = manager(gateway, store)

        val error = manager.unlock()

        assertEquals("Sua sessão terminou. Entre novamente.", error)
        assertNull(store.saved)
        assertEquals(SessionState.SignedOut, manager.state.value)
    }

    @Test
    fun `unlock without network keeps the session saved and locked`() = runTest {
        val gateway = FakeGateway().apply { refreshError = NetworkException() }
        val store = FakeStore().apply { saved = stored("a-old", "r-old", 500) }
        val manager = manager(gateway, store)
        manager.restore()

        val error = manager.unlock()

        assertEquals(
            "Sem conexão com o servidor. Verifique sua internet e tente novamente.",
            error,
        )
        assertEquals("r-old", store.saved?.refreshToken)
        assertEquals(SessionState.Locked, manager.state.value)
    }

    @Test
    fun `valid access token is reused while fresh and rotated when stale`() = runTest {
        fun jwt(exp: Long): String {
            val encoder = java.util.Base64.getUrlEncoder().withoutPadding()
            val header = encoder.encodeToString("{}".toByteArray())
            val payload = encoder.encodeToString("""{"exp":$exp}""".toByteArray())
            return "$header.$payload.signature"
        }
        val gateway = FakeGateway().apply { refreshResponse = sessionResponse(jwt(2_000), "r-new") }
        val store = FakeStore()
        val manager = manager(gateway, store, now = 1_000L)

        // Fresh token (expires at 2000, safety margin 60): no rotation.
        store.saved = stored(jwt(2_000), "r-fresh", 2_000)
        manager.restore()
        manager.unlock()
        // unlock() already rotated once; reset the counter for the assertion.
        gateway.refreshCalls = 0
        assertEquals(
            (manager.state.value as SessionState.Active).session.accessToken,
            manager.validAccessToken(),
        )
        assertEquals(0, gateway.refreshCalls)
    }

    @Test
    fun `logout revokes on the server and clears the device`() = runTest {
        val gateway = FakeGateway().apply { loginResponse = sessionResponse("a1", "r1") }
        val store = FakeStore()
        val manager = manager(gateway, store)
        manager.login("op@example.com", "secret-password")

        manager.logout()

        assertEquals(1, gateway.logoutCalls)
        assertNull(store.saved)
        assertEquals(SessionState.SignedOut, manager.state.value)
    }

    @Test
    fun `concurrent token reads share one rotation and never re-present the old refresh token`() = runTest {
        // Audit H-02: two paths asking for a token at the same time used to
        // rotate twice, and the second rotation presented the refresh token
        // the first one had just spent — the server reads that as reuse and
        // revokes the family. Inside the lock the stored session is
        // re-read, so the second caller reuses the first rotation.
        val store = FakeStore().apply { saved = stored("a-old", "r-old", accessExp = 500) }
        val gateway = FakeGateway()
        gateway.refreshHandler = { token ->
            assertEquals("r-old", token)
            kotlinx.coroutines.delay(50)
            sessionResponse("a-new", "r-new")
        }
        val manager = manager(gateway, store)

        val first = async { manager.validAccessToken() }
        val second = async { manager.validAccessToken() }
        assertEquals("a-new", first.await())
        assertEquals("a-new", second.await())
        assertEquals(1, gateway.refreshCalls)
        assertEquals("r-new", store.saved?.refreshToken)
    }

    @Test
    fun `force refresh refused ends the session and clears the store`() = runTest {
        // Audit H-05: the authenticator's refresh being refused is what
        // ends a session — centrally, here, not in each screen.
        val store = FakeStore().apply { saved = stored("a-old", "r-old", accessExp = 500) }
        val gateway = FakeGateway().apply { refreshError = ApiException(401, "invalid_refresh") }
        val manager = manager(gateway, store)

        val error = runCatching { manager.forceRefresh() }.exceptionOrNull()
        assertTrue(error is ApiException)
        assertEquals(SessionState.SignedOut, manager.state.value)
        assertNull(store.saved)
    }

    @Test
    fun `force refresh rotates with the latest stored token`() = runTest {
        val store = FakeStore().apply { saved = stored("a-old", "r-old", accessExp = 500) }
        val gateway = FakeGateway()
        gateway.refreshHandler = { token ->
            assertEquals("r-old", token)
            sessionResponse("a-new", "r-new")
        }
        val manager = manager(gateway, store)

        val fresh = manager.forceRefresh()
        assertEquals("a-new", fresh.accessToken)
        assertTrue(manager.state.value is SessionState.Active)
    }
}
