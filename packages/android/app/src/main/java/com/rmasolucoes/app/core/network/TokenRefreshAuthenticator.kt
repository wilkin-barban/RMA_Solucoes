package com.rmasolucoes.app.core.network

import okhttp3.Authenticator
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route

/**
 * The single 401 policy of the whole app (audit H-01/H-02/H-05): every
 * authenticated route — JSON calls, photo uploads, PDF and photo downloads,
 * foreground and WorkManager alike — goes through this authenticator,
 * because they all share the one OkHttp client.
 *
 * On a 401 the request is retried once, and only once:
 * - If the token it carried is no longer the session's current token (a
 *   concurrent path already rotated it), the retry simply carries the
 *   current token. No second refresh is started: presenting an
 *   already-rotated refresh token is exactly what the server reads as
 *   reuse and answers by revoking the whole session family.
 * - Otherwise the single-flight refresh runs (serialized inside the
 *   session layer) and the retry carries the fresh token. When the refresh
 *   itself is refused, the session is over: no retry, and the session layer
 *   moves the app to the sign-in gate.
 *
 * Requests without an `Authorization` header (the update check) and the
 * auth endpoints themselves (sign-in, refresh, logout) are never touched:
 * a refused sign-in is an answer, not a stale token.
 */
class TokenRefreshAuthenticator(
    private val bridge: SessionTokenBridge,
) : Authenticator {

    override fun authenticate(route: Route?, response: Response): Request? {
        val request = response.request
        val authorization = request.header(HEADER_AUTHORIZATION) ?: return null
        if (isAuthEndpoint(request.url.encodedPath)) return null
        if (response.priorResponse != null) return null // already retried once

        val sentToken = authorization.removePrefix(BEARER_PREFIX).trim()
        if (sentToken.isEmpty()) return null

        val current = bridge.accessTokenProvider?.invoke()
        if (!current.isNullOrBlank() && current != sentToken) {
            return request.withBearer(current)
        }

        val fresh = bridge.refresher?.invoke()
        if (fresh.isNullOrBlank() || fresh == sentToken) return null
        return request.withBearer(fresh)
    }

    private fun Request.withBearer(token: String): Request =
        newBuilder().header(HEADER_AUTHORIZATION, BEARER_PREFIX + token).build()

    private fun isAuthEndpoint(path: String): Boolean =
        path.endsWith("/api/auth/login") ||
            path.endsWith("/api/auth/login/mfa") ||
            path.endsWith("/api/auth/login/recovery") ||
            path.endsWith("/api/auth/refresh") ||
            path.endsWith("/api/auth/logout")

    private companion object {
        const val HEADER_AUTHORIZATION = "Authorization"
        const val BEARER_PREFIX = "Bearer "
    }
}
