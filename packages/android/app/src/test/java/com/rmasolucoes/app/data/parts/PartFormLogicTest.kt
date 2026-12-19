package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.PartDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PartFormLogicTest {

    @Test
    fun `parses the operator's money text into cents`() {
        assertEquals(9990L, PartFormLogic.parseCostToCents("99,90"))
        assertEquals(9990L, PartFormLogic.parseCostToCents("99,9"))
        assertEquals(123456L, PartFormLogic.parseCostToCents("1.234,56"))
        assertEquals(10000L, PartFormLogic.parseCostToCents("100"))
        assertEquals(0L, PartFormLogic.parseCostToCents("0"))
        assertEquals(5L, PartFormLogic.parseCostToCents("0,05"))
        assertEquals(9990L, PartFormLogic.parseCostToCents("R$ 99,90"))
    }

    @Test
    fun `rejects money text that cannot be read safely`() {
        assertNull(PartFormLogic.parseCostToCents(""))
        assertNull(PartFormLogic.parseCostToCents("abc"))
        assertNull(PartFormLogic.parseCostToCents("12.34,56"))
        assertNull(PartFormLogic.parseCostToCents("99,900"))
        assertNull(PartFormLogic.parseCostToCents("-10,00"))
        assertNull(PartFormLogic.parseCostToCents("1.234.567.890,00"))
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
