package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class AuthErrorMessagesTest {

    @Test
    fun `known codes map to clear pt-BR messages`() {
        assertEquals(
            "E-mail ou senha incorretos. Confira os dados e tente novamente.",
            AuthErrorMessages.forCode("invalid_credentials"),
        )
        assertEquals(
            "Código de verificação incorreto. Confira o código no seu aplicativo autenticador e tente novamente.",
            AuthErrorMessages.forCode("invalid_mfa_code"),
        )
        assertEquals(
            "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.",
            AuthErrorMessages.forCode("too_many_requests"),
        )
        assertEquals(AuthErrorMessages.SESSION_ENDED, AuthErrorMessages.forCode("session_expired"))
    }

    @Test
    fun `unknown codes never leak the raw code`() {
        val message = AuthErrorMessages.forCode("some_internal_code")
        assertEquals(AuthErrorMessages.UNKNOWN, message)
        assertFalse(message.contains("some_internal_code"))
        assertEquals(AuthErrorMessages.UNKNOWN, AuthErrorMessages.forCode(null))
    }

    @Test
    fun `jwt expiry reads the exp claim`() {
        val encoder = java.util.Base64.getUrlEncoder().withoutPadding()
        val header = encoder.encodeToString("{}".toByteArray())
        val payload = encoder.encodeToString("""{"exp":1893456000}""".toByteArray())
        assertEquals(1893456000L, JwtExpiry.epochSeconds("$header.$payload.sig"))
        assertEquals(0L, JwtExpiry.epochSeconds("not-a-jwt"))
    }
}
