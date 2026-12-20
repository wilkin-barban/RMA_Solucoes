package com.rmasolucoes.app.feature.account

import com.rmasolucoes.app.core.network.SessionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AccountPresentationTest {

    private fun session(
        origin: String = "web",
        deviceName: String? = null,
        current: Boolean = false,
    ) = SessionDto(
        id = "s1",
        startedAt = "2026-12-19T08:00:00.000Z",
        lastRefreshedAt = "2026-12-19T11:30:00.000Z",
        expiresAt = "2026-12-19T16:00:00.000Z",
        current = current,
        clientOrigin = origin,
        deviceName = deviceName,
    )

    @Test
    fun `an android session reads as the app, with its device name as title`() {
        val session = session(origin = "android", deviceName = "Samsung SM-G991B")
        assertEquals("Aplicativo Android", AccountPresentation.originLabel(session))
        assertEquals("Samsung SM-G991B", AccountPresentation.sessionTitle(session))
        assertTrue(AccountPresentation.sessionSubtitle(session).startsWith("Aplicativo Android · "))
    }

    @Test
    fun `a web session without device name reads as the browser`() {
        val session = session(origin = "web")
        assertEquals("Navegador web", AccountPresentation.originLabel(session))
        assertEquals("Navegador web", AccountPresentation.sessionTitle(session))
    }

    @Test
    fun `instants format in the operator timezone`() {
        // 11:30 UTC is 08:30 in America/Sao_Paulo (UTC-3).
        assertEquals("19/12/2026 às 08:30", AccountPresentation.formatInstant("2026-12-19T11:30:00.000Z"))
        assertNull(AccountPresentation.formatInstant("not-a-date"))
        assertNull(AccountPresentation.formatInstant(null))
    }

    @Test
    fun `password rules mirror the server schema`() {
        assertEquals(
            "Informe a senha atual.",
            AccountPresentation.passwordProblem("", "nova-senha-1", "nova-senha-1"),
        )
        assertEquals(
            "A nova senha precisa de pelo menos 8 caracteres.",
            AccountPresentation.passwordProblem("atual-123", "curta", "curta"),
        )
        assertEquals(
            "A nova senha é igual à atual. Escolha uma senha diferente.",
            AccountPresentation.passwordProblem("mesma-123", "mesma-123", "mesma-123"),
        )
        assertEquals(
            "A confirmação não confere com a nova senha.",
            AccountPresentation.passwordProblem("atual-123", "nova-senha-1", "outra-senha-1"),
        )
        assertNull(AccountPresentation.passwordProblem("atual-123", "nova-senha-1", "nova-senha-1"))
    }
@Test
    fun `profile rules demand the password only for an e-mail change`() {
        assertEquals(
            "Informe seu nome.",
            AccountPresentation.profileProblem(" ", "op@example.com", "op@example.com", ""),
        )
        assertEquals(
            "Informe um e-mail válido.",
            AccountPresentation.profileProblem("Ronaldo", "sem-arroba", "op@example.com", ""),
        )
        assertEquals(
            "Informe a senha atual para alterar o e-mail de acesso.",
            AccountPresentation.profileProblem("Ronaldo", "novo@example.com", "op@example.com", ""),
        )
        assertNull(AccountPresentation.profileProblem("Ronaldo", "novo@example.com", "op@example.com", "atual-123"))
        assertNull(AccountPresentation.profileProblem("Ronaldo", "op@example.com", "op@example.com", ""))
    }

    @Test
    fun `mfa code and proof rules`() {
        assertEquals(
            "Informe o código de 6 dígitos do aplicativo autenticador.",
            AccountPresentation.mfaCodeProblem(""),
        )
        assertTrue(AccountPresentation.mfaCodeProblem("12345")!!.contains("6 dígitos"))
        assertNull(AccountPresentation.mfaCodeProblem("123456"))
        assertEquals(
            "Informe a senha atual.",
            AccountPresentation.mfaProofProblem("", "123456"),
        )
        assertTrue(AccountPresentation.mfaProofProblem("atual-123", "")!!.contains("código atual"))
        assertNull(AccountPresentation.mfaProofProblem("atual-123", "ABCD-EFGH"))
    }
}
