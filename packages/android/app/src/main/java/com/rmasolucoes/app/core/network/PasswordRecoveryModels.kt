package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for the password recovery the backend exposes under
 * `/api/auth` (diseño cerrado, diciembre de 2026):
 *
 *  - Vía A — clave de dispositivo: la app registra una clave pública
 *    EC P-256 generada en el Android Keystore y, para redefinir la senha
 *    desde Minha Conta, firma con biometría un desafío de un solo uso.
 *  - Vía B — MFA como factor público: un código TOTP o un código de
 *    recuperación válido emite un `resetToken` intermedio que el endpoint
 *    de reset canjea por la nueva senha y un par de tokens fresco.
 *
 * `client` es REQUIRED en los cuerpos que lo llevan, por la misma razón
 * que en [LoginRequest]: con valor por defecto igual a «android»,
 * kotlinx.serialization lo omitiría del cable.
 */

@Serializable
data class DeviceKeyRegisterRequest(
    /** Clave pública EC P-256 como X.509 SubjectPublicKeyInfo (DER) en base64 estándar. */
    val publicKey: String,
    val label: String? = null,
)

@Serializable
data class DeviceKeyDto(
    val id: String,
    val label: String? = null,
    val createdAt: String,
    val lastUsedAt: String? = null,
)

@Serializable
data class DeviceKeysResponseDto(
    val deviceKeys: List<DeviceKeyDto> = emptyList(),
)

@Serializable
data class DeviceKeyRevokeRequest(
    val currentPassword: String,
)

@Serializable
data class DeviceChallengeRequest(
    val keyId: String,
)

/** El desafío de la vía A: `nonce` en base64url, válido 5 minutos y de un solo uso. */
@Serializable
data class DeviceChallengeDto(
    val keyId: String,
    val nonce: String,
    val expiresAt: String,
)

@Serializable
data class DeviceResetConfirmRequest(
    val keyId: String,
    val nonce: String,
    /** Firma ES256 (ASN.1 DER) del payload fijado, en base64 estándar. */
    val signature: String,
    val newPassword: String,
    val client: String,
    val deviceName: String,
)

@Serializable
data class PasswordResetVerifyRequest(
    val email: String,
    /** Un código TOTP de 6 dígitos o un código de recuperación. */
    val code: String,
)

@Serializable
data class PasswordResetVerifyDto(
    val resetToken: String,
)

@Serializable
data class PasswordResetRequest(
    val resetToken: String,
    val newPassword: String,
    val client: String,
    val deviceName: String,
)
