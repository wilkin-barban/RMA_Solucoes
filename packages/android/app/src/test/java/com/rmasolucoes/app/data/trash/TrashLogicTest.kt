package com.rmasolucoes.app.data.trash

import com.rmasolucoes.app.core.network.PurgeRemovedDto
import com.rmasolucoes.app.core.network.PurgeResultDto
import com.rmasolucoes.app.core.network.TrashClientDto
import com.rmasolucoes.app.core.network.TrashContractDto
import com.rmasolucoes.app.core.network.TrashDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Lixeira logic (Fase 2, increment 4): the web panel's own rules —
 * section labels, purge availability and its disabled reasons, the
 * strong confirmation text with its scope note, the audit labels and
 * the operator-clock timestamps.
 */
class TrashLogicTest {

    private fun trash(clients: Int, contracts: Int) = TrashDto(
        clients = (1..clients).map { TrashClientDto("cl-$it", "Cliente $it") },
        contracts = (1..contracts).map {
            TrashContractDto("ct-$it", "cl-1", "Cliente 1", "HOURLY_FROM_FIRST_VISIT")
        },
    )

    @Test
    fun `section labels and purge buttons read like the web`() {
        assertEquals("clientes", TrashLogic.kindLabel(TrashLogic.KIND_CLIENTS))
        assertEquals("contratos", TrashLogic.kindLabel(TrashLogic.KIND_CONTRACTS))
        assertEquals("toda a lixeira", TrashLogic.kindLabel(TrashLogic.KIND_ALL))
        assertEquals("Esvaziar clientes", TrashLogic.purgeButtonLabel(TrashLogic.KIND_CLIENTS))
        assertEquals("Esvaziar toda a lixeira", TrashLogic.purgeButtonLabel(TrashLogic.KIND_ALL))
    }

    @Test
    fun `purge counts follow the section`() {
        val trash = trash(clients = 2, contracts = 3)
        assertEquals(2, TrashLogic.purgeCount(trash, TrashLogic.KIND_CLIENTS))
        assertEquals(3, TrashLogic.purgeCount(trash, TrashLogic.KIND_CONTRACTS))
        assertEquals(5, TrashLogic.purgeCount(trash, TrashLogic.KIND_ALL))
        assertTrue(TrashLogic.canPurge(trash, TrashLogic.KIND_ALL))
        assertFalse(TrashLogic.canPurge(trash(0, 0), TrashLogic.KIND_ALL))
        assertFalse(TrashLogic.canPurge(trash(0, 1), TrashLogic.KIND_CLIENTS))
    }

    @Test
    fun `a disabled purge always says why`() {
        assertEquals(
            "Aguarde a operação em andamento na lixeira.",
            TrashLogic.purgeDisabledReason(trash(1, 1), TrashLogic.KIND_ALL, saving = true),
        )
        assertEquals(
            "Não há clientes na lixeira para excluir.",
            TrashLogic.purgeDisabledReason(trash(0, 1), TrashLogic.KIND_CLIENTS, saving = false),
        )
        assertEquals(
            "Não há contratos na lixeira para excluir.",
            TrashLogic.purgeDisabledReason(trash(1, 0), TrashLogic.KIND_CONTRACTS, saving = false),
        )
        assertEquals(
            "A lixeira está vazia: não há clientes nem contratos para excluir.",
            TrashLogic.purgeDisabledReason(trash(0, 0), TrashLogic.KIND_ALL, saving = false),
        )
        assertNull(TrashLogic.purgeDisabledReason(trash(1, 0), TrashLogic.KIND_CLIENTS, saving = false))
    }

    @Test
    fun `the purge confirmation names the scope, the permanence and the backup`() {
        val clients = TrashLogic.purgeConfirmText(TrashLogic.KIND_CLIENTS)
        assertTrue(clients.startsWith("Esvaziar clientes?"))
        assertTrue(clients.contains("Os contratos desses clientes que já estão na lixeira também serão excluídos."))
        assertTrue(clients.contains("A exclusão é permanente. Um backup automático será criado antes da operação."))

        val contracts = TrashLogic.purgeConfirmText(TrashLogic.KIND_CONTRACTS)
        assertTrue(contracts.startsWith("Esvaziar contratos?"))
        assertFalse(contracts.contains("também serão excluídos"))
        assertTrue(contracts.contains("backup automático"))
    }

    @Test
    fun `contract rows read their billing mode like the web trash`() {
        assertEquals(
            "Abono com visitas incluídas",
            TrashLogic.contractBillingLabel("RETAINER_WITH_INCLUDED_VISITS"),
        )
        assertEquals(
            "Por hora desde a primeira visita",
            TrashLogic.contractBillingLabel("HOURLY_FROM_FIRST_VISIT"),
        )
    }

    @Test
    fun `the deleted line names the operator or says it is unknown`() {
        assertEquals(
            "Excluído em 20/12/2026 10:05 · Operador: Ronaldo Mendes",
            TrashLogic.deletedLine("2026-12-20T13:05:00Z", "Ronaldo Mendes"),
        )
        assertEquals(
            "Excluído em Data indisponível · Operador: Não informado",
            TrashLogic.deletedLine(null, null),
        )
    }

    @Test
    fun `timestamps land on the operator clock, not on UTC`() {
        // 13:05 UTC is 10:05 in America/Sao_Paulo (UTC-3, no DST).
        assertEquals("20/12/2026 10:05", TrashLogic.timestampLabel("2026-12-20T13:05:00Z"))
        assertEquals("Data indisponível", TrashLogic.timestampLabel("not-a-date"))
        assertEquals("Data indisponível", TrashLogic.timestampLabel(null))
    }

    @Test
    fun `audit labels cover the trash trail and keep unknown codes`() {
        assertEquals("Cliente movido para a lixeira", TrashLogic.auditActionLabel("client.trashed"))
        assertEquals("Cliente restaurado", TrashLogic.auditActionLabel("client.restored"))
        assertEquals("Contrato excluído definitivamente", TrashLogic.auditActionLabel("contract.purged"))
        assertEquals("Foto adicionada", TrashLogic.auditActionLabel("part.photo_added"))
        assertEquals("entry.created", TrashLogic.auditActionLabel("entry.created"))
        assertEquals("Cliente", TrashLogic.auditEntityLabel("client"))
        assertEquals("Peça", TrashLogic.auditEntityLabel("part"))
        assertEquals("12345678…", TrashLogic.shortId("12345678-abcd"))
        assertEquals("—", TrashLogic.shortId(null))
    }

    @Test
    fun `a full audit page means there may be more`() {
        assertTrue(TrashLogic.auditHasMore(TrashLogic.AUDIT_PAGE_SIZE))
        assertFalse(TrashLogic.auditHasMore(TrashLogic.AUDIT_PAGE_SIZE - 1))
        assertFalse(TrashLogic.auditHasMore(0))
    }

    @Test
    fun `the purge notice counts what was removed`() {
        assertEquals(
            "Exclusão definitiva concluída: 1 cliente e 1 contrato removidos.",
            TrashLogic.purgeResultNotice(PurgeResultDto(PurgeRemovedDto(clients = 1, contracts = 1))),
        )
        assertEquals(
            "Exclusão definitiva concluída: 2 clientes e 3 contratos removidos.",
            TrashLogic.purgeResultNotice(PurgeResultDto(PurgeRemovedDto(clients = 2, contracts = 3))),
        )
        assertEquals(
            "Exclusão definitiva concluída: 1 cliente removido.",
            TrashLogic.purgeResultNotice(PurgeResultDto(PurgeRemovedDto(clients = 1))),
        )
        assertEquals(
            "Nada foi removido: a lixeira já estava vazia.",
            TrashLogic.purgeResultNotice(PurgeResultDto(PurgeRemovedDto())),
        )
    }
}
