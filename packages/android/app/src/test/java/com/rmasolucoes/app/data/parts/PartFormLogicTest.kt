package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.PartDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PartFormLogicTest {

    @Test
    fun `parses the masked money text digits as cents`() {
        // The app's one money mask (auditoria Android 30/12/2026, H1): the
        // field's text is the masked form and its digits ARE the cents, so
        // the sequence the operator types for R$ 180,00 — 18000 — reads back
        // as 18000 cents, never as R$ 18.000,00 as the old free-text reais
        // reading did.
        assertEquals(9990L, PartFormLogic.parseCostToCents("99,90"))
        assertEquals(123456L, PartFormLogic.parseCostToCents("1.234,56"))
        assertEquals(18000L, PartFormLogic.parseCostToCents("180,00"))
        assertEquals(0L, PartFormLogic.parseCostToCents("0,00"))
        assertEquals(5L, PartFormLogic.parseCostToCents("0,05"))
    }

    @Test
    fun `an empty or digit-less cost is not a value`() {
        assertNull(PartFormLogic.parseCostToCents(""))
        assertNull(PartFormLogic.parseCostToCents("abc"))
    }

    @Test
    fun `typing digits shifts them in as cents, like every money field`() {
        // The mask the field applies on every keystroke (ContractFormLogic,
        // shared with contratos, fatura e pagamento): "18000" becomes the
        // text "180,00" — and that text parses to the R$ 180,00 the
        // operator meant.
        val masked = com.rmasolucoes.app.data.contracts.ContractFormLogic
            .maskMoneyWithCursor("18000", 5)
        assertEquals("180,00", masked.text)
        assertEquals(18000L, PartFormLogic.parseCostToCents(masked.text))
    }

    @Test
    fun `formats cents back into the editable text`() {
        assertEquals("99,90", PartFormLogic.formatCostText(9990))
        assertEquals("1.234,56", PartFormLogic.formatCostText(123456))
        assertEquals("0,00", PartFormLogic.formatCostText(0))
    }

    @Test
    fun `validation names the first missing field`() {
        assertTrue(PartFormLogic.validationError(PartDraft())!!.contains("nome da peça"))
        assertTrue(
            PartFormLogic.validationError(PartDraft(name = "Sensor"))!!
                .contains("Selecione a máquina"),
        )
        assertTrue(
            PartFormLogic.validationError(PartDraft(name = "Sensor", equipmentId = "eq-1"))!!
                .contains("custo da peça"),
        )
        assertNull(
            PartFormLogic.validationError(
                PartDraft(name = "Sensor", equipmentId = "eq-1", costText = "99,90"),
            ),
        )
    }

    @Test
    fun `builds the strict payloads, pinning the read version on update`() {
        val draft = PartDraft(
            editingId = "p-1", editingVersion = 3,
            name = "  Sensor  ", equipmentId = "eq-1", costText = "99,90", notes = "  trocado  ",
        )
        val create = PartFormLogic.toInput(draft, "e-1")!!
        assertEquals("e-1", create.entryId)
        assertEquals("Sensor", create.name)
        assertEquals(9990L, create.costCents)
        assertEquals("trocado", create.notes)
        val update = PartFormLogic.toUpdate(draft)!!
        assertEquals(3, update.version)
        assertEquals(9990L, update.costCents)
    }

    @Test
    fun `a blank draft pre-selects the only machine, and only then`() {
        assertEquals("eq-1", PartFormLogic.blankDraft(listOf("eq-1")).equipmentId)
        assertNull(PartFormLogic.blankDraft(listOf("eq-1", "eq-2")).equipmentId)
        assertNull(PartFormLogic.blankDraft(emptyList()).equipmentId)
    }

    @Test
    fun `draft from a stored part round-trips its fields`() {
        val part = PartDto(
            id = "p-1", entryId = "e-1", clientId = "c-1", equipmentId = "eq-2",
            name = "Sensor", costCents = 123456, notes = "nota", version = 7, photos = 2,
        )
        val draft = PartFormLogic.draftFrom(part)
        assertEquals("p-1", draft.editingId)
        assertEquals(7, draft.editingVersion)
        assertEquals("1.234,56", draft.costText)
        assertEquals("nota", draft.notes)
    }

}
