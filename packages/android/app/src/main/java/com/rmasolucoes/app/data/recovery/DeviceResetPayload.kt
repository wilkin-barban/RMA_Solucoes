package com.rmasolucoes.app.data.recovery

import java.security.MessageDigest

/**
 * El formato EXACTO que la app firma en la vía A de recuperación de senha,
 * fijado por test en el backend (`deviceResetPayload` en
 * packages/backend/src/auth.js): líneas unidas con `\n`, SIN salto final,
 * codificadas en UTF-8 al firmar:
 *
 * ```
 * RMA-DEVICE-RESET-V1
 * <user_id>
 * <key_id>
 * <nonce>
 * <sha256_hex_minúsculas(newPassword)>
 * ```
 *
 * Lógica pura a propósito: es lo único de la firma que la JVM puede probar.
 * La firma en sí (Keystore + BiometricPrompt) vive en [DeviceKeyManager] y
 * no es testeable en JVM.
 */
object DeviceResetPayload {

    const val VERSION: String = "RMA-DEVICE-RESET-V1"

    /** SHA-256 de los bytes UTF-8 de [value], en hexadecimal minúsculo. */
    fun sha256Hex(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    /** La cadena exacta a firmar: sin salto de línea final. */
    fun build(userId: String, keyId: String, nonce: String, newPassword: String): String =
        listOf(VERSION, userId, keyId, nonce, sha256Hex(newPassword)).joinToString("\n")
}
