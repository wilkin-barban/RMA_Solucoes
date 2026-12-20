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

/**
 * `PUT /api/auth/me` (Fase 2, increment 6): the profile the web panel
 * edits — name and e-mail. [currentPassword] is only sent when the
 * e-mail changes (the server demands it then and rejects a wrong one
 * with `invalid_current_password`); with `explicitNulls = false` a null
 * is omitted from the wire, exactly like the web client sends it.
 */
@Serializable
data class ProfileUpdateDto(
    val name: String,
    val email: String,
    val currentPassword: String? = null,
)

/** The profile answer: the user, plus `sessionsRevoked` when the e-mail changed. */
@Serializable
data class ProfileResultDto(
    val id: String,
    val name: String,
    val email: String,
    val mfaEnabled: Boolean = false,
    val sessionsRevoked: Boolean = false,
)

/** `POST /api/auth/mfa/setup`: the secret to type into the authenticator app. */
@Serializable
data class MfaSetupDto(
    val secret: String,
    val otpauth: String,
    val mfaEnabled: Boolean = false,
)

/** `POST /api/auth/mfa/enable`: the one-time recovery codes of the fresh activation. */
@Serializable
data class MfaEnableResultDto(
    val mfaEnabled: Boolean = false,
    val sessionsRevoked: Boolean = false,
    val recoveryCodes: List<String> = emptyList(),
)

/** The password + current-code proof the MFA regeneration and disable demand. */
@Serializable
data class MfaProofDto(
    val password: String,
    /** A 6-digit authenticator code or a recovery code. */
    val code: String,
)

/** `POST /api/auth/mfa/recovery-codes`: a new unconfirmed batch plus its confirm token. */
@Serializable
data class MfaRecoveryCodesResultDto(
    val recoveryCodes: List<String> = emptyList(),
    val confirmationToken: String,
)

@Serializable
data class MfaConfirmDto(
    val confirmationToken: String,
)

/** `POST /api/auth/mfa/disable`: the plain success, with every session revoked. */
@Serializable
data class MfaDisableResultDto(
    val success: Boolean = false,
    val sessionsRevoked: Boolean = false,
)

/** `POST /api/auth/mfa/enable`: the 6-digit code from the authenticator app. */
@Serializable
data class MfaEnableRequestDto(
    val code: String,
)
