package com.rmasolucoes.app.feature.auth

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.AuthUserDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class LoginViewModelTest {

    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private class FakeStore : SessionStore {
        var saved: StoredSession? = null
        override suspend fun load(): StoredSession? = saved
        override suspend fun save(session: StoredSession) { saved = session }
        override suspend fun clear() { saved = null }
        override suspend fun hasSession(): Boolean = saved != null
    }

    private class FakeGateway(
        var loginResponse: AuthResponseDto? = null,
        var loginError: Exception? = null,
    ) : AuthGateway {
        override suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto {
            loginError?.let { throw it }
            return loginResponse!!
        }

        override suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto {
            loginError?.let { throw it }
            return loginResponse!!
        }

        override suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto {
            loginError?.let { throw it }
            return loginResponse!!
        }

        override suspend fun refresh(refreshToken: String): AuthResponseDto = loginResponse!!
        override suspend fun logout(refreshToken: String) = Unit
        override suspend fun me(accessToken: String): MeDto = throw UnsupportedOperationException()
    }

    private fun viewModel(gateway: FakeGateway): LoginViewModel =
        LoginViewModel(SessionManager(gateway, FakeStore(), deviceName = "Pixel 8"))

    private fun sessionResponse() = AuthResponseDto(
        accessToken = "a1",
        refreshToken = "r1",
        user = AuthUserDto(id = "u1", name = "Ronaldo", email = "op@example.com", mfaEnabled = false),
        sessionExpiresAt = "2026-12-18T20:00:00.000Z",
    )

    @Test
    fun `empty form shows field messages and does not call the server`() = runTest {
        val viewModel = viewModel(FakeGateway())
        viewModel.submitCredentials()
        assertEquals("Informe o e-mail.", viewModel.uiState.value.emailError)
        assertEquals("Informe a senha.", viewModel.uiState.value.passwordError)
    }

    @Test
    fun `invalid email and short password are field errors`() = runTest {
        val viewModel = viewModel(FakeGateway())
        viewModel.onEmailChange("not-an-email")
        viewModel.onPasswordChange("short")
        viewModel.submitCredentials()
        assertEquals("Informe um e-mail válido.", viewModel.uiState.value.emailError)
        assertEquals("A senha tem pelo menos 8 caracteres.", viewModel.uiState.value.passwordError)
    }

    @Test
    fun `mfa challenge moves to the code step`() = runTest {
        val viewModel = viewModel(
            FakeGateway(loginResponse = AuthResponseDto(mfaRequired = true, mfaToken = "challenge-1")),
        )
        viewModel.onEmailChange("op@example.com")
        viewModel.onPasswordChange("secret-password")
        viewModel.submitCredentials()
        advanceUntilIdle()
        assertEquals(LoginStep.Mfa, viewModel.uiState.value.step)
        assertNull(viewModel.uiState.value.errorMessage)
    }

    @Test
    fun `wrong credentials show the mapped message on the credentials step`() = runTest {
        val viewModel = viewModel(FakeGateway(loginError = ApiException(401, "invalid_credentials")))
        viewModel.onEmailChange("op@example.com")
        viewModel.onPasswordChange("wrong-password")
        viewModel.submitCredentials()
        advanceUntilIdle()
        assertEquals(LoginStep.Credentials, viewModel.uiState.value.step)
        assertEquals(
            "E-mail ou senha incorretos. Confira os dados e tente novamente.",
            viewModel.uiState.value.errorMessage,
        )
    }

    @Test
    fun `a 429 login reveals the forgot password entry and a 401 does not`() = runTest {
        val limited = viewModel(
            FakeGateway(loginError = ApiException(429, "too_many_requests", retryAfterSec = 60)),
        )
        limited.onEmailChange("op@example.com")
        limited.onPasswordChange("secret-password")
        limited.submitCredentials()
        advanceUntilIdle()
        assertEquals(true, limited.uiState.value.showForgotPassword)

        val refused = viewModel(FakeGateway(loginError = ApiException(401, "invalid_credentials")))
        refused.onEmailChange("op@example.com")
        refused.onPasswordChange("wrong-password")
        refused.submitCredentials()
        advanceUntilIdle()
        assertEquals(false, refused.uiState.value.showForgotPassword)
    }

    @Test
    fun `mfa code must have six digits before sending`() = runTest {
        val viewModel = viewModel(
            FakeGateway(loginResponse = AuthResponseDto(mfaRequired = true, mfaToken = "challenge-1")),
        )
        viewModel.onEmailChange("op@example.com")
        viewModel.onPasswordChange("secret-password")
        viewModel.submitCredentials()
        advanceUntilIdle()
        viewModel.onCodeChange("123")
        viewModel.submitMfa()
        assertEquals("Informe o código de 6 dígitos.", viewModel.uiState.value.codeError)
    }

    @Test
    fun `recovery step is reachable from mfa and back`() = runTest {
        val viewModel = viewModel(
            FakeGateway(loginResponse = AuthResponseDto(mfaRequired = true, mfaToken = "challenge-1")),
        )
        viewModel.onEmailChange("op@example.com")
        viewModel.onPasswordChange("secret-password")
        viewModel.submitCredentials()
        advanceUntilIdle()
        viewModel.useRecoveryCode()
        assertEquals(LoginStep.Recovery, viewModel.uiState.value.step)
        viewModel.backToMfa()
        assertEquals(LoginStep.Mfa, viewModel.uiState.value.step)
    }

    @Test
    fun `successful login leaves the form without errors`() = runTest {
        val viewModel = viewModel(FakeGateway(loginResponse = sessionResponse()))
        viewModel.onEmailChange("op@example.com")
        viewModel.onPasswordChange("secret-password")
        viewModel.submitCredentials()
        advanceUntilIdle()
        assertNull(viewModel.uiState.value.errorMessage)
        assertEquals(false, viewModel.uiState.value.isLoading)
    }

    @Test
    fun `session ending forgets the typed secrets but keeps the email`() = runTest {
        // Audit H-09: the password and the MFA/recovery codes must not sit
        // in the form's state after the session they belonged to is gone.
        val gateway = FakeGateway()
        val manager = SessionManager(gateway, FakeStore(), deviceName = "Pixel 8")
        val viewModel = LoginViewModel(manager)
        viewModel.onEmailChange("op@example.com")
        viewModel.onPasswordChange("secret-password")
        viewModel.onCodeChange("123456")
        viewModel.onRecoveryCodeChange("ABCD-EFGH")
        advanceUntilIdle()

        manager.restore() // no stored session -> SignedOut
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals("", state.password)
        assertEquals("", state.code)
        assertEquals("", state.recoveryCode)
        assertEquals("op@example.com", state.email)
        assertEquals(LoginStep.Credentials, state.step)
    }
}
