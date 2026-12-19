package com.rmasolucoes.app.core.network

import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The single 401 policy (audit H-01/H-02/H-05): on a 401, retry once —
 * with the session's current token when another path already rotated it,
 * or with the token of the single-flight refresh. Never a second refresh
 * for the same refusal, never a touch on the auth endpoints themselves.
 */
class TokenRefreshAuthenticatorTest {

    private fun bridge(current: String?, refreshed: String?, onRefresh: () -> Unit = {}): SessionTokenBridge =
        SessionTokenBridge().apply {
            accessTokenProvider = { current }
            refresher = { onRefresh(); refreshed }
        }

    private fun request(path: String = "/api/entries", token: String? = "a-old"): Request {
        val builder = Request.Builder().url("https://example.test$path")
        if (token != null) builder.header("Authorization", "Bearer $token")
        return builder.build()
    }

    private fun unauthorized(request: Request, prior: Response? = null): Response =
        Response.Builder()
            .request(request)
            .protocol(Protocol.HTTP_1_1)
            .code(401)
            .message("Unauthorized")
            .apply { if (prior != null) priorResponse(prior) }
            .build()

    @Test
    fun `request without authorization is left alone`() {
        val authenticator = TokenRefreshAuthenticator(bridge("a-new", "a-newer"))
        assertNull(authenticator.authenticate(null, unauthorized(request(token = null))))
    }

    @Test
    fun `auth endpoints are never retried`() {
        val authenticator = TokenRefreshAuthenticator(bridge("a-new", "a-newer"))
        assertNull(authenticator.authenticate(null, unauthorized(request(path = "/api/auth/refresh"))))
        assertNull(authenticator.authenticate(null, unauthorized(request(path = "/api/auth/login"))))
    }

    @Test
    fun `a token already rotated elsewhere is simply replaced, without refreshing`() {
        var refreshes = 0
        val authenticator = TokenRefreshAuthenticator(bridge(current = "a-new", refreshed = "a-newer", onRefresh = { refreshes++ }))
        val retry = authenticator.authenticate(null, unauthorized(request(token = "a-old")))
        assertEquals("Bearer a-new", retry?.header("Authorization"))
        assertEquals(0, refreshes)
    }

    @Test
    fun `the current token refused triggers the single refresh and retries with the fresh one`() {
        var refreshes = 0
        val authenticator = TokenRefreshAuthenticator(bridge(current = "a-old", refreshed = "a-new", onRefresh = { refreshes++ }))
        val retry = authenticator.authenticate(null, unauthorized(request(token = "a-old")))
        assertEquals("Bearer a-new", retry?.header("Authorization"))
        assertEquals(1, refreshes)
    }

    @Test
    fun `a refused refresh means the session is over and there is no retry`() {
        val authenticator = TokenRefreshAuthenticator(bridge(current = "a-old", refreshed = null))
        assertNull(authenticator.authenticate(null, unauthorized(request(token = "a-old"))))
    }

    @Test
    fun `a refresh that returns the same token does not loop`() {
        val authenticator = TokenRefreshAuthenticator(bridge(current = "a-old", refreshed = "a-old"))
        assertNull(authenticator.authenticate(null, unauthorized(request(token = "a-old"))))
    }

    @Test
    fun `an already retried response is not retried again`() {
        val authenticator = TokenRefreshAuthenticator(bridge(current = "a-new", refreshed = "a-newer"))
        val first = unauthorized(request(token = "a-old"))
        val second = unauthorized(request(token = "a-new"), prior = first)
        assertNull(authenticator.authenticate(null, second))
    }
}
