package com.rmasolucoes.app.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The 409 catalogue (Fase 2, increment 2): every structural refusal of
 * contracts, vigências and equipamentos reads with the web panel's own
 * sentence — the operator must never need the other app to understand
 * what the server said.
 */
class ContractErrorMessagesTest {

    @Test
    fun `contract trash refusals quote the web`() {
        assertEquals(
            "Não é possível excluir o contrato: existem lançamentos vinculados.",
            ContractErrorMessages.forError("contract_has_entries", null),
        )
        assertEquals(
            "Não é possível excluir o contrato: existem fechamentos ou eventos de fechamento vinculados.",
            ContractErrorMessages.forError("contract_has_closings", null),
        )
        assertEquals(
            "Não é possível alterar o tipo do contrato porque existem lançamentos vinculados. " +
                "Mantenha o tipo anterior ou crie outro contrato.",
            ContractErrorMessages.forError("contract_type_has_entries", null),
        )
    }

    @Test
    fun `rate schedule refusals quote the web`() {
        assertEquals(
            "A vigência não foi salva porque já existe outra com esta data de início. " +
                "Escolha outra data ou edite a vigência existente.",
            ContractErrorMessages.forError("duplicate_effective_from", null),
        )
        assertEquals(
            "A vigência se sobrepõe a outra. Revise a data informada.",
            ContractErrorMessages.forError("overlapping_rate_schedule", null),
        )
        assertEquals(
            "A vigência não foi alterada porque deixaria datas sem tarifa para cobrança. " +
                "Ajuste o período anterior ou a data final antes de continuar.",
            ContractErrorMessages.forError("coverage_gap", null),
        )
        assertEquals(
            "A vigência não foi excluída porque é a única vigência do contrato e pode ser " +
                "necessária para cobranças. Cadastre outra vigência antes de excluir.",
            ContractErrorMessages.forError("last_rate_schedule", null),
        )
    }

    @Test
    fun `closed month names the attempted action and says nothing changed`() {
        assertEquals(
            "O mês não está em rascunho. Reabra o fechamento para alterar lançamentos ou " +
                "vigências do mês. Nenhuma alteração foi realizada: o mês continua fechado.",
            ContractErrorMessages.forError("closed_month_immutable", null),
        )
    }

    @Test
    fun `equipment refusal prefers the server's own sentence`() {
        val server = "Este equipamento possui lançamentos vinculados e não pode ser excluído. " +
            "O histórico das visitas precisa ser preservado."
        assertEquals(server, ContractErrorMessages.forError("equipment_has_entries", server))
        assertEquals(
            "Este equipamento possui lançamentos vinculados e não pode ser excluído ou movido. " +
                "O histórico das visitas precisa ser preservado.",
            ContractErrorMessages.forError("equipment_has_entries", null),
        )
    }

    @Test
    fun `unknown codes fall back to the server message, then to a plain refusal`() {
        assertEquals("Motivo do servidor.", ContractErrorMessages.forError("other_code", "Motivo do servidor."))
        assertEquals(
            "O servidor recusou a operação. Tente novamente.",
            ContractErrorMessages.forError("other_code", null),
        )
        assertEquals(
            "O servidor recusou a operação. Tente novamente.",
            ContractErrorMessages.forError(null, null),
        )
    }

    @Test
    fun `alerts carry a short title and keep a distinct server detail expandable`() {
        val alert = ContractAlerts.alert("overlapping_rate_schedule", "overlap detail from server")
        assertEquals("A vigência não foi salva", alert.title)
        assertEquals("A vigência se sobrepõe a outra. Revise a data informada.", alert.body)
        assertEquals("overlap detail from server", alert.detail)

        val same = ContractAlerts.alert("equipment_has_entries", "Este equipamento possui lançamentos.")
        assertEquals("Este equipamento possui lançamentos.", same.body)
        assertNull("a body repeated as detail would show twice", same.detail)
    }

    @Test
    fun `a duplicated equipment name quotes the server, with its sentence as fallback`() {
        val server = "Já existe um equipamento com este nome neste cliente. " +
            "Equipamentos com o mesmo nome confundem a escolha da máquina nos lançamentos; " +
            "escolha um nome diferente."
        assertEquals(server, ContractErrorMessages.forError("equipment_name_duplicated", server))
        assertEquals(server, ContractErrorMessages.forError("equipment_name_duplicated", null))
        assertEquals(server, ContractErrorMessages.forError("equipment_name_duplicated", "  "))

        val alert = ContractAlerts.alert("equipment_name_duplicated", null)
        assertEquals("O equipamento não foi salvo", alert.title)
        assertEquals(server, alert.body)
        assertNull(alert.detail)
    }
}
