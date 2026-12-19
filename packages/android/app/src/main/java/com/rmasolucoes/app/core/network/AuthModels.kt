package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for the auth contract the backend already exposes
 * (packages/contracts/openapi.json, Fase 0.1). The app declares itself as an
 * Android client at login (Fase 0.2): the server stamps `client`/`deviceName`
 * into the session, so the audit trail and the session list can tell the apps
 * apart.
 *
 * `client` is a REQUIRED property on purpose: kotlinx.serialization does not
 * encode a property whose value equals its default, so as a defaulted
 * property it silently never reached the server and sessions were stamped
 * as web (found by the Fechamento cycle of increment 5, whose event history
 * is the first screen that shows the origin).
 */

const val CLIENT_ORIGIN_ANDROID = "android"

@Serializable
data class LoginRequest(
    val email: String,
    val password: String,
    val client: String,
    val deviceName: String,
)

@Serializable
data class MfaLoginRequest(
    val mfaToken: String,
    val code: String,
    val client: String,
    val deviceName: String,
)

@Serializable
data class RecoveryLoginRequest(
    val mfaToken: String,
    val code: String,
    val client: String,
    val deviceName: String,
)

@Serializable
data class RefreshRequest(
    val refreshToken: String,
)

@Serializable
data class LogoutRequest(
    val refreshToken: String,
)

@Serializable
data class AuthUserDto(
    val id: String,
    val name: String,
    val email: String,
    val mfaEnabled: Boolean,
)

/**
 * One body, two shapes (see the AuthTokens schema): an opened session carries
 * the token pair; an account with MFA answers the challenge instead. Exactly
 * one of the two shapes is present.
 */
@Serializable
data class AuthResponseDto(
    val accessToken: String? = null,
    val refreshToken: String? = null,
    val user: AuthUserDto? = null,
    val sessionExpiresAt: String? = null,
    val mfaRequired: Boolean? = null,
    val mfaToken: String? = null,
)

@Serializable
data class MeDto(
    val id: String,
    val name: String,
    val email: String,
    val mfaEnabled: Boolean,
    val createdAt: String? = null,
    val sessionExpiresAt: String? = null,
)

@Serializable
data class ApiErrorBody(
    val error: String? = null,
    val message: String? = null,
)
