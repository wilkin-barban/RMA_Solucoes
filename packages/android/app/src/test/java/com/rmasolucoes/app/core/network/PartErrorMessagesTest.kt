package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PartErrorMessagesTest {

    @Test
    fun `closed month names the block and that nothing changed`() {
        val text = PartErrorMessages.forError("closing_closed")
        assertTrue(text.contains("mês está fechado"))
        assertTrue(text.contains("Nenhuma alteração foi realizada"))
    }

    @Test
    fun `server message wins for the photo refusals that carry one`() {
        val server = "Esta foto já está na coluna Antes. Exclua a foto repetida ou escolha outra imagem."
        assertEquals(server, PartErrorMessages.forError("photo_duplicate", server))
        assertEquals(
            "A foto excede 10 MB. Escolha um arquivo menor e tente novamente.",
            PartErrorMessages.forError("file_too_large", "A foto excede 10 MB. Escolha um arquivo menor e tente novamente."),
        )
    }

    @Test
    fun `limit without a server message falls back to the five-per-side rule`() {
        val text = PartErrorMessages.forError("photo_limit_reached")
        assertTrue(text.contains("máximo de 5 fotos"))
    }

    @Test
    fun `version conflict tells the operator the list was refreshed`() {
        val text = PartErrorMessages.forError("part_version_conflict")
        assertTrue(text.contains("alterada em outro lugar"))
        assertEquals("Peça alterada em outro lugar", PartErrorMessages.titleFor("part_version_conflict"))
    }

    @Test
    fun `unknown codes never surface raw`() {
        assertEquals(AuthErrorMessages.UNKNOWN, PartErrorMessages.forError("some_new_code"))
        assertEquals(AuthErrorMessages.UNKNOWN, PartErrorMessages.forError(null))
    }

    @Test
    fun `a part exception reads through the catalogue`() {
        val error = PartApiException(409, "closing_closed", null)
        assertEquals(409, error.httpStatus)
        assertTrue(error.userMessage.contains("mês está fechado"))
    }

    @Test
    fun unlinkedEquipmentExplainsTheLinkRequirement() {
        assertTrue(PartErrorMessages.forError("equipment_not_linked").contains("vinculado a este lançamento"))
    }
}
