package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Clientes error catalogue (Fase 2, increment 1): the web's sentences for the web's codes. */
class ClientErrorMessagesTest {

    @Test
    fun `cnpj conflict quotes the server sentence, which names the owner`() {
        val message = ClientErrorMessages.forError(
            "cnpj_already_used",
            "Este CNPJ já está cadastrado para o cliente Padaria Aurora",
        )
        assertEquals("Este CNPJ já está cadastrado para o cliente Padaria Aurora", message)
    }

    @Test
    fun `cnpj conflict without a server sentence still explains`() {
        val message = ClientErrorMessages.forError("cnpj_already_used", null)
        assertTrue(message.contains("já está cadastrado"))
    }

    @Test
    fun `trash refusals mirror the web panel wording`() {
        assertEquals(
            "Não é possível excluir o cliente: existem contratos vinculados.",
            ClientErrorMessages.forError("client_has_contracts"),
        )
        assertEquals(
            "Não é possível excluir o cliente: existem equipamentos vinculados.",
            ClientErrorMessages.forError("client_has_equipments"),
        )
    }

    @Test
    fun `generic codes fall back to the shared catalogue`() {
        assertEquals(
            "Confira os campos informados e tente novamente.",
            ClientErrorMessages.forError("invalid_request"),
        )
        assertEquals(
            "O registro não foi encontrado. Atualize a lista e tente novamente.",
            ClientErrorMessages.forError("not_found"),
        )
        assertEquals(AuthErrorMessages.UNKNOWN, ClientErrorMessages.forError("something_new"))
    }

    @Test
    fun `alert titles name the problem`() {
        assertEquals("Cliente com contratos", ClientAlerts.alert("client_has_contracts").title)
        assertEquals("Cliente com equipamentos", ClientAlerts.alert("client_has_equipments").title)
        assertEquals("CNPJ já cadastrado", ClientAlerts.alert("cnpj_already_used", "Este CNPJ já está cadastrado para o cliente X").title)
    }
}
