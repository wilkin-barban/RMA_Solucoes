package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Minha Conta completa wire models (Fase 2, increment 6) against the
 * real backend contract of `packages/backend/src/auth.js`: the profile
 * save (the current password only rides along when the e-mail changes),
 * the 2FA setup/enable answers and the recovery-code batch with its
 * confirmation token.
 */
class AccountProfileMfaSerializationTest {

    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

    @Test
    fun `profile without an e-mail change omits the current password`() {
        val body = json.encodeToString(
            ProfileUpdateDto.serializer(),
            ProfileUpdateDto(name = "Ronaldo", email = "op@example.com"),
        )
        assertFalse(body.contains("currentPassword"))
    }

    @Test
    fun `profile with an e-mail change sends the current password`() {
        val body = json.encodeToString(
            ProfileUpdateDto.serializer(),
            ProfileUpdateDto(name = "Ronaldo", email = "novo@example.com", currentPassword = "segredo-1"),
        )
        assertTrue(body.contains(""""currentPassword":"segredo-1""""))
    }

    @Test
    fun `parses the profile answer with its revocation flag`() {
        val result = json.decodeFromString<ProfileResultDto>(
            """{"id":"u1","name":"Ronaldo","email":"novo@example.com","mfaEnabled":true,"sessionsRevoked":true}""",
        )
        assertEquals("novo@example.com", result.email)
        assertTrue(result.mfaEnabled)
        assertTrue(result.sessionsRevoked)
    }

    @Test
    fun `parses the mfa setup and enable answers`() {
        val setup = json.decodeFromString<MfaSetupDto>(
            """{"secret":"JBSWY3DPEHPK3PXP","otpauth":"otpauth://totp/RMA:op@example.com?secret=JBSWY3DPEHPK3PXP","mfaEnabled":false}""",
        )
        assertEquals("JBSWY3DPEHPK3PXP", setup.secret)
        assertTrue(setup.otpauth.startsWith("otpauth://totp/"))
        val enabled = json.decodeFromString<MfaEnableResultDto>(
            """{"mfaEnabled":true,"sessionsRevoked":true,"recoveryCodes":["ABCD-EFGH-IJKL","MNOP-QRST-UVWX"]}""",
        )
        assertTrue(enabled.mfaEnabled)
        assertEquals(2, enabled.recoveryCodes.size)
    }

    @Test
    fun `parses the regenerated batch with its confirmation token`() {
        val batch = json.decodeFromString<MfaRecoveryCodesResultDto>(
            """{"recoveryCodes":["ABCD-EFGH-IJKL"],"confirmationToken":"token-123"}""",
        )
        assertEquals("token-123", batch.confirmationToken)
        assertEquals(1, batch.recoveryCodes.size)
    }

    @Test
    fun `the proof body carries password and code`() {
        val body = json.encodeToString(
            MfaProofDto.serializer(),
            MfaProofDto(password = "segredo-1", code = "123456"),
        )
        assertTrue(body.contains(""""password":"segredo-1""""))
        assertTrue(body.contains(""""code":"123456""""))
    }
}
