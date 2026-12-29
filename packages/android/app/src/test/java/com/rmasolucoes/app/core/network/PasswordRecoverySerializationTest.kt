package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Los cuerpos de la recuperación de senha en el cable: los campos exactos
 * de los contratos `/api/auth/device-*` y `/api/auth/password-reset*`, y
 * el `client: "android"` presente (REQUIRED a propósito, como en el login).
 */
class PasswordRecoverySerializationTest {

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    @Test
    fun `device key register body carries public key and label`() {
        val body = json.encodeToString(
            DeviceKeyRegisterRequest.serializer(),
            DeviceKeyRegisterRequest(publicKey = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE", label = "Pixel 8"),
        )
        assertTrue(body.contains("\"publicKey\":\"MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE\""))
        assertTrue(body.contains("\"label\":\"Pixel 8\""))
    }

    @Test
    fun `device key register body omits a null label`() {
        val body = json.encodeToString(
            DeviceKeyRegisterRequest.serializer(),
            DeviceKeyRegisterRequest(publicKey = "abc"),
        )
        assertFalse(body.contains("label"))
    }

    @Test
    fun `device reset confirm body declares the android client`() {
        val body = json.encodeToString(
            DeviceResetConfirmRequest.serializer(),
            DeviceResetConfirmRequest(
                keyId = "key-1",
                nonce = "nonce-1",
                signature = "MEUCIQ==",
                newPassword = "nova-senha-123",
                client = CLIENT_ORIGIN_ANDROID,
                deviceName = "Pixel 8",
            ),
        )
        assertTrue(body.contains("\"client\":\"android\""))
        assertTrue(body.contains("\"deviceName\":\"Pixel 8\""))
        assertTrue(body.contains("\"newPassword\":\"nova-senha-123\""))
    }

    @Test
    fun `password reset body declares the android client`() {
        val body = json.encodeToString(
            PasswordResetRequest.serializer(),
            PasswordResetRequest(
                resetToken = "token-1",
                newPassword = "nova-senha-123",
                client = CLIENT_ORIGIN_ANDROID,
                deviceName = "Pixel 8",
            ),
        )
        assertTrue(body.contains("\"client\":\"android\""))
        assertTrue(body.contains("\"resetToken\":\"token-1\""))
    }

    @Test
    fun `device keys and challenge answers decode`() {
        val keys = json.decodeFromString<DeviceKeysResponseDto>(
            """{"deviceKeys":[{"id":"k1","label":"Pixel 8","createdAt":"2026-12-29T10:00:00.000Z","lastUsedAt":null}]}""",
        )
        assertEquals(1, keys.deviceKeys.size)
        assertEquals("k1", keys.deviceKeys[0].id)
        assertEquals(null, keys.deviceKeys[0].lastUsedAt)

        val challenge = json.decodeFromString<DeviceChallengeDto>(
            """{"keyId":"k1","nonce":"abc_-123","expiresAt":"2026-12-29T10:05:00.000Z"}""",
        )
        assertEquals("abc_-123", challenge.nonce)

        val verify = json.decodeFromString<PasswordResetVerifyDto>("""{"resetToken":"tok"}""")
        assertEquals("tok", verify.resetToken)
    }
}
