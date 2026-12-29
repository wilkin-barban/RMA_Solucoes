package com.rmasolucoes.app.data.recovery

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

/**
 * El payload de firma de la vía A está fijado por test en el backend
 * (`deviceResetPayload` en packages/backend/src/auth.js): estas pruebas
 * fijan el mismo formato del lado Android — líneas unidas con `\n`, sin
 * salto final, y el SHA-256 de la nueva senha en hexadecimal minúsculo.
 * La firma con Keystore no es testeable en JVM y queda fuera a propósito.
 */
class DeviceResetPayloadTest {

    @Test
    fun `sha256 hex is lowercase hex of the utf-8 bytes`() {
        // Vectores conocidos de SHA-256.
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            DeviceResetPayload.sha256Hex("abc"),
        )
        assertEquals(
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            DeviceResetPayload.sha256Hex(""),
        )
        assertEquals(
            "1460d7c3c4f7f6a354eccc7e5069630257310cd87aea27c57ec10854764885b1",
            DeviceResetPayload.sha256Hex("nova-senha-123"),
        )
    }

    @Test
    fun `payload is the exact five lines joined with newline and no trailing newline`() {
        val payload = DeviceResetPayload.build(
            userId = "user-1",
            keyId = "key-1",
            nonce = "abc123_nonce-",
            newPassword = "nova-senha-123",
        )
        assertEquals(
            "RMA-DEVICE-RESET-V1\n" +
                "user-1\n" +
                "key-1\n" +
                "abc123_nonce-\n" +
                "1460d7c3c4f7f6a354eccc7e5069630257310cd87aea27c57ec10854764885b1",
            payload,
        )
        assertFalse(payload.endsWith("\n"))
        assertEquals(5, payload.split("\n").size)
    }

    @Test
    fun `payload changes with every field`() {
        val base = DeviceResetPayload.build("u", "k", "n", "nova-senha-123")
        assertFalse(base == DeviceResetPayload.build("u2", "k", "n", "nova-senha-123"))
        assertFalse(base == DeviceResetPayload.build("u", "k2", "n", "nova-senha-123"))
        assertFalse(base == DeviceResetPayload.build("u", "k", "n2", "nova-senha-123"))
        assertFalse(base == DeviceResetPayload.build("u", "k", "n", "outra-senha-456"))
    }
}
