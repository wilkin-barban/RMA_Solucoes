package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Feriados refusal catalogue (Fase 2, increment 5): the version
 * conflict quotes the server's own sentence — it names the way out —
 * and the rest reads like the web panel for the same codes.
 */
class HolidayErrorMessagesTest {

    @Test
    fun `version conflict prefers the server sentence`() {
        val server = "O feriado foi alterado por outro operador. Atualize a lista e revise os valores atuais antes de salvar novamente."
        assertEquals(server, HolidayErrorMessages.forError("holiday_version_conflict", server))
    }

    @Test
    fun `version conflict without a server sentence uses the same words`() {
        assertEquals(
            "O feriado foi alterado por outro operador. Atualize a lista e revise os valores atuais antes de salvar novamente.",
            HolidayErrorMessages.forError("holiday_version_conflict", null),
        )
    }

    @Test
    fun `invalid request asks to review the fields`() {
        assertTrue(HolidayErrorMessages.forError("invalid_request").contains("Confira os dados"))
    }

    @Test
    fun `not found asks to refresh the list`() {
        assertTrue(HolidayErrorMessages.forError("not_found").contains("Atualize a lista"))
    }

    @Test
    fun `the exception exposes the catalogue sentence`() {
        val error = HolidayApiException(409, "holiday_version_conflict", null)
        assertEquals(409, error.httpStatus)
        assertTrue(error.userMessage.contains("outro operador"))
    }
}
