package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for Minha Conta (Fase 1, increment 6), mirroring the real
 * backend answers of Fase 0.2: `GET /api/auth/me` (already modelled as
 * [MeDto]), `GET /api/auth/sessions`, `DELETE /api/auth/sessions/:id` and
 * `PUT /api/auth/me/password`. Nothing here is invented: a capability the
 * backend does not expose does not appear in the account screen.
 */

@Serializable
data class SessionDto(
    val id: String,
    val startedAt: String,
    val lastRefreshedAt: String,
    val expiresAt: String,
    val current: Boolean = false,
    /** Fase 0.2: which application opened the session ("web" | "android"). */
    val clientOrigin: String = "web",
    val deviceName: String? = null,
)

@Serializable
data class SessionsResponseDto(
    val sessions: List<SessionDto> = emptyList(),
)

@Serializable
data class PasswordChangeRequest(
    val currentPassword: String,
    val newPassword: String,
)

/** The plain success answer of the session revoke and the password change. */
@Serializable
data class AccountSuccessDto(
    val success: Boolean = false,
    /** Set when the revoked session was the caller's own. */
    val current: Boolean = false,
)

/**
 * The 409 answer of `DELETE /api/auth/sessions/:id`: the session IS revoked
 * (it can no longer be renewed), but an old access token minted without a
 * session id may live on until its own expiry — the server says so, with
 * its own pt-BR message, instead of claiming a clean cut.
 */
@Serializable
data class SessionRevokePartialDto(
    val error: String? = null,
    val message: String? = null,
    val revocationApplied: Boolean = false,
    val current: Boolean = false,
    val noSidAccessPossibleUntil: String? = null,
)
