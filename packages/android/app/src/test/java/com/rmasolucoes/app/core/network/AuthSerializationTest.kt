package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Regression guard for the Fase 0.2 origin stamp: the login body must carry
 * `client: "android"` on the wire. With the property defaulted, kotlinx
 * serialization silently omitted it (a property equal to its default is not
 * encoded) and the server stamped Android sessions as web — found by the
 * Fechamento cycle of Fase 1 increment 5, whose event history is the first
 * screen that shows the origin.
 */
class AuthSerializationTest {

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    @Test
    fun theLoginBodyDeclaresTheAndroidClient() {
        val body = json.encodeToString(
            LoginRequest.serializer(),
            LoginRequest(
                email = "op@example.com",
                password = "secret",
                client = CLIENT_ORIGIN_ANDROID,
                deviceName = "Emulator",
            ),
        )
        assertTrue(body.contains("\"client\":\"android\""))
        assertTrue(body.contains("\"deviceName\":\"Emulator\""))
    }

    @Test
    fun theMfaAndRecoveryBodiesDeclareTheAndroidClient() {
        val mfa = json.encodeToString(
            MfaLoginRequest.serializer(),
            MfaLoginRequest(mfaToken = "t", code = "123456", client = CLIENT_ORIGIN_ANDROID, deviceName = "Emulator"),
        )
        assertTrue(mfa.contains("\"client\":\"android\""))
        val recovery = json.encodeToString(
            RecoveryLoginRequest.serializer(),
            RecoveryLoginRequest(mfaToken = "t", code = "CODE", client = CLIENT_ORIGIN_ANDROID, deviceName = "Emulator"),
        )
        assertTrue(recovery.contains("\"client\":\"android\""))
    }
}
