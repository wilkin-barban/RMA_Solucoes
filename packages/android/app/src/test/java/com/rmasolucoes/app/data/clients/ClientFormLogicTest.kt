package com.rmasolucoes.app.data.clients

import com.rmasolucoes.app.core.network.ClientDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Clientes form rules (Fase 2, increment 1): the CNPJ port must agree
 * with the server's `validCnpj` on every shape — numeric and alphanumeric,
 * masked and raw — because the operator reads the field's answer before
 * the save, and a disagreement would be a lie in one of the two apps.
 */
class ClientFormLogicTest {

    @Test
    fun `valid numeric CNPJ, masked and raw`() {
        assertTrue(ClientFormLogic.isValidCnpj("12.345.678/0001-95"))
        assertTrue(ClientFormLogic.isValidCnpj("12345678000195"))
        assertTrue(ClientFormLogic.isValidCnpj("99.888.777/0001-00"))
    }

    @Test
    fun `valid alphanumeric CNPJ, the web wizard's own example`() {
        assertTrue(ClientFormLogic.isValidCnpj("12.ABC.345/01DE-35"))
        assertTrue(ClientFormLogic.isValidCnpj("12abc34501de35"))
    }

    @Test
    fun `wrong check digits are invalid`() {
        assertFalse(ClientFormLogic.isValidCnpj("12.345.678/0001-96"))
        assertFalse(ClientFormLogic.isValidCnpj("11.222.333/4444-55"))
        assertFalse(ClientFormLogic.isValidCnpj("12.ABC.345/01DE-36"))
    }

    @Test
    fun `repeated series and wrong shapes are invalid`() {
        assertFalse(ClientFormLogic.isValidCnpj("00.000.000/0000-00"))
        assertFalse(ClientFormLogic.isValidCnpj("AA.AAA.AAA/AAAA-99"))
        assertFalse(ClientFormLogic.isValidCnpj("123"))
        assertFalse(ClientFormLogic.isValidCnpj(""))
        assertFalse(ClientFormLogic.isValidCnpj("12.345.678/0001-9@"))
    }

    @Test
    fun `normalization strips punctuation and uppercases`() {
        assertEquals("12ABC34501DE35", ClientFormLogic.normalizeCnpj("12.abc.345/01de-35"))
        assertEquals("12345678000195", ClientFormLogic.normalizeCnpj(" 12.345.678/0001-95 "))
    }

    @Test
    fun `format applies the full mask`() {
        assertEquals("12.345.678/0001-95", ClientFormLogic.formatCnpj("12345678000195"))
        assertEquals("12.ABC.345/01DE-35", ClientFormLogic.formatCnpj("12ABC34501DE35"))
        assertEquals("123", ClientFormLogic.formatCnpj("123"))
    }

    @Test
    fun `mask grows progressively and keeps the cursor at the end while typing`() {
        var text = ""
        for (char in "12345678000195") {
            val masked = ClientFormLogic.maskCnpjWithCursor(text + char, (text + char).length)
            text = masked.text
            assertEquals("cursor must end the text while typing forward", text.length, masked.cursor)
        }
        assertEquals("12.345.678/0001-95", text)
    }

    @Test
    fun `mask accepts letters and never permutes characters`() {
        var text = ""
        for (char in "12ABC34501DE35") {
            val masked = ClientFormLogic.maskCnpjWithCursor(text + char, (text + char).length)
            text = masked.text
        }
        assertEquals("12.ABC.345/01DE-35", text)
    }

    @Test
    fun `mask caps at fourteen positions`() {
        val masked = ClientFormLogic.maskCnpjWithCursor("12345678000195999", 17)
        assertEquals("12.345.678/0001-95", masked.text)
    }

    @Test
    fun `search finds by name without accents and by CNPJ digits`() {
        val clients = listOf(
            ClientDto("1", "São Paulo Ferragens", "12345678000195"),
            ClientDto("2", "Padaria Aurora", null),
            ClientDto("3", "Mercado Bom Dia", "99888777000100"),
        )
        assertEquals(listOf("1"), ClientFormLogic.filterClients(clients, "sao paulo").map { it.id })
        assertEquals(listOf("1"), ClientFormLogic.filterClients(clients, "SÃO").map { it.id })
        assertEquals(listOf("3"), ClientFormLogic.filterClients(clients, "99.888").map { it.id })
        assertEquals(listOf("2"), ClientFormLogic.filterClients(clients, "aurora").map { it.id })
        assertEquals(3, ClientFormLogic.filterClients(clients, "  ").size)
        assertEquals(0, ClientFormLogic.filterClients(clients, "inexistente").size)
    }
}
