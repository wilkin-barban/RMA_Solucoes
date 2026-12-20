package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The Lixeira error catalogue (Fase 2, increment 4): every stable
 * server code the trash can answer reads exactly like the web panel's
 * `parameterError` for the same code, and the CNPJ conflict keeps the
 * server's own sentence, which names the owning client.
 */
class TrashErrorMessagesTest {

    @Test
    fun `the purge refusals read like the web`() {
        assertEquals(
            "Não é possível esvaziar clientes que ainda possuem contratos em uso. " +
                "Mova os contratos para a lixeira primeiro.",
            TrashErrorMessages.forError("purge_blocked"),
        )
        assertEquals(
            "Não foi possível esvaziar a lixeira. Nada foi removido; tente novamente.",
            TrashErrorMessages.forError("purge_failed"),
        )
        assertEquals(
            "A lixeira mudou durante a operação e nada foi removido. Tente novamente.",
            TrashErrorMessages.forError("backup_stale"),
        )
    }

    @Test
    fun `the restore order refusal names the first step`() {
        assertEquals(
            "O contrato não foi restaurado porque seu cliente está na lixeira. " +
                "Restaure o cliente primeiro e tente novamente.",
            TrashErrorMessages.forError("client_trashed"),
        )
    }

    @Test
    fun `the cnpj conflict keeps the server sentence`() {
        val server = "Este CNPJ pertence ao cliente Padaria Aurora, que está na Lixeira. " +
            "Restaure esse cadastro em vez de criar outro."
        assertEquals(server, TrashErrorMessages.forError("cnpj_already_used", server))
        assertEquals(
            "Este CNPJ já está cadastrado para outro cliente. Confira o número e tente novamente.",
            TrashErrorMessages.forError("cnpj_already_used", null),
        )
    }

    @Test
    fun `stale rows and bad requests are named`() {
        assertEquals(
            "Este cliente não está na Lixeira. Atualize a lista e tente novamente.",
            TrashErrorMessages.forError("client_not_deleted"),
        )
        assertEquals(
            "Este contrato não está na Lixeira. Atualize a lista e tente novamente.",
            TrashErrorMessages.forError("contract_not_deleted"),
        )
        assertEquals(
            "O registro não foi encontrado. Atualize a lista e tente novamente.",
            TrashErrorMessages.forError("not_found"),
        )
        assertEquals(
            "Confira os dados informados e tente novamente.",
            TrashErrorMessages.forError("invalid_request"),
        )
    }

    @Test
    fun `the exception exposes the catalogue sentence`() {
        val error = TrashApiException(409, "purge_blocked", null)
        assertEquals(409, error.httpStatus)
        assertEquals("purge_blocked", error.code)
        assertEquals(TrashErrorMessages.forError("purge_blocked"), error.userMessage)
    }
}
