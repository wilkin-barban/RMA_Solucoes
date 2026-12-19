package com.rmasolucoes.app.data.entries

import com.rmasolucoes.app.core.network.EntryDto
import com.rmasolucoes.app.core.network.EntryMaterialDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EntryFormLogicTest {

    @Test
    fun parsesBrazilianDatesStrictly() {
        assertEquals("2026-12-02", EntryFormLogic.parseDateBr("02/12/2026"))
        assertEquals("2024-02-29", EntryFormLogic.parseDateBr("29/02/2024"))
        assertNull(EntryFormLogic.parseDateBr("29/02/2026"))
        assertNull(EntryFormLogic.parseDateBr("31/04/2026"))
        assertNull(EntryFormLogic.parseDateBr("2026-12-02"))
        assertNull(EntryFormLogic.parseDateBr("2/12/2026"))
        assertEquals("02/12/2026", EntryFormLogic.formatDateBr("2026-12-02"))
    }

    @Test
    fun grossWindowWrapsPastMidnight() {
        assertEquals(240, EntryFormLogic.grossMinutes("22:00", "02:00"))
        assertEquals(540, EntryFormLogic.grossMinutes("08:00", "17:00"))
        assertEquals(1440, EntryFormLogic.grossMinutes("08:00", "08:00"))
        assertNull(EntryFormLogic.grossMinutes("24:00", "17:00"))
        assertNull(EntryFormLogic.grossMinutes("8:00", "17:00"))
    }

    @Test
    fun longVisitAsksOnlyOverTwelveGrossHours() {
        val base = EntryDraft(dateBr = "02/12/2026", start = "08:00", end = "20:00")
        assertNull(EntryFormLogic.longVisitMessage(base, null)) // exactly 12 h: no confirmation
        val long = base.copy(end = "20:01")
        val message = EntryFormLogic.longVisitMessage(long, null)
        assertTrue(message!!.contains("12:01 brutas"))
        assertTrue(message.contains("do mesmo dia"))
        val overnight = EntryDraft(dateBr = "02/12/2026", start = "10:00", end = "09:00")
        assertTrue(EntryFormLogic.longVisitMessage(overnight, null)!!.contains("do dia seguinte (03/12/2026)"))
    }

    @Test
    fun longVisitIsNotReaskedForAnUnchangedEdit() {
        val stored = EntryDto(
            id = "e1", clientUuid = "u1", contractId = "c1", date = "2026-12-02",
            attendance = "BILLED", start = "08:00", end = "23:30",
        )
        val draft = EntryFormLogic.draftFrom(stored)
        assertNull(EntryFormLogic.longVisitMessage(draft, stored))
        val changed = draft.copy(end = "23:45")
        assertTrue(EntryFormLogic.longVisitMessage(changed, stored) != null)
    }

    @Test
    fun absenceNeedsNoWindowAndPreviewsAsZero() {
        val draft = EntryDraft(dateBr = "02/12/2026", attendance = "ABSENCE", start = "", end = "")
        assertNull(EntryFormLogic.validationError(draft, fixedMonthly = false))
        val input = EntryFormLogic.toInput(draft, "c1", fixedMonthly = false)!!
        assertNull(input.start)
        assertNull(input.end)
        assertEquals(0L, EntryFormLogic.absencePreview().amountCents)
    }

    @Test
    fun validationNamesTheMissingPiece() {
        assertTrue(EntryFormLogic.validationError(EntryDraft(dateBr = ""), false)!!.contains("data da visita"))
        val noTimes = EntryDraft(dateBr = "02/12/2026", start = "", end = "")
        assertTrue(EntryFormLogic.validationError(noTimes, false)!!.contains("o início e o fim"))
        val fixed = EntryDraft(dateBr = "02/12/2026")
        assertTrue(EntryFormLogic.validationError(fixed, fixedMonthly = true)!!.contains("incluído na mensalidade"))
        assertNull(EntryFormLogic.validationError(fixed.copy(chargeTreatment = "EXTRA"), fixedMonthly = true))
    }

    @Test
    fun inputCarriesExplicitMealMinutesOnlyWhenTyped() {
        val draft = EntryDraft(
            dateBr = "02/12/2026", start = "22:00", end = "02:00",
            lunch = true, lunchMinutesText = "", dinner = true, dinnerMinutesText = "45",
            equipmentIds = listOf("eq1"), note = "  Troca de resistência  ",
        )
        val input = EntryFormLogic.toInput(draft, "c1", fixedMonthly = false)!!
        assertEquals("2026-12-02", input.date)
        assertNull(input.lunchMinutes) // blank: the vigência's default applies
        assertEquals(45, input.dinnerMinutes)
        assertEquals(listOf("eq1"), input.equipmentIds)
        assertEquals("Troca de resistência", input.note)
        assertNull(input.chargeTreatment)
    }

    @Test
    fun editRoundTripsStoredMaterialsAndExplicitMinutes() {
        val stored = EntryDto(
            id = "e1", clientUuid = "u1", contractId = "c1", date = "2026-12-03",
            attendance = "BILLED", start = "20:00", end = "22:00",
            lunch = true, lunchMinutes = 30,
            materials = listOf(EntryMaterialDto(id = "m1", description = "Sensor", quantity = 1.0, unitPriceCents = 9990)),
        )
        val draft = EntryFormLogic.draftFrom(stored)
        assertEquals("03/12/2026", draft.dateBr)
        assertEquals("30", draft.lunchMinutesText)
        val input = EntryFormLogic.toInput(draft, "c1", fixedMonthly = false)!!
        assertEquals(1, input.materials.size)
        assertEquals("Sensor", input.materials.single().description)
        assertEquals(30, input.lunchMinutes)
        assertEquals("u1", input.clientUuid)
    }

    @Test
    fun blankDraftUsesTodayInsideTheMonthAndItsFirstDayOtherwise() {
        val today = java.time.LocalDate.of(2026, 12, 19)
        assertEquals("19/12/2026", EntryFormLogic.blankDraft("2026-12", today).dateBr)
        assertEquals("01/11/2026", EntryFormLogic.blankDraft("2026-11", today).dateBr)
        assertEquals("2027-01", EntryFormLogic.shiftMonth("2026-12", 1))
        assertEquals("2026-11", EntryFormLogic.shiftMonth("2026-12", -1))
    }

    @Test
    fun rowHeadingAndBandReadLikeTheMockup() {
        val entry = EntryDto(
            id = "e1", clientUuid = "u1", contractId = "c1", date = "2026-12-02",
            attendance = "BILLED", start = "22:00", end = "02:00",
        )
        // 2026-12-02 is a Wednesday; the mockup's "Ter" was illustrative data.
        assertEquals("Qua, 2 de dez · 22:00–02:00", EntryFormLogic.rowHeading(entry))
        val calc = com.rmasolucoes.app.core.network.EntryCalculationDto(
            normalMinutes = 120, extraMinutes = 60, amountCents = 61000,
        )
        assertEquals("faixa Extra", EntryFormLogic.bandLabel(calc))
        assertEquals("faixa Especial", EntryFormLogic.bandLabel(calc.copy(specialMinutes = 10)))
        assertEquals("faixa Normal", EntryFormLogic.bandLabel(calc.copy(extraMinutes = 0)))
        assertNull(EntryFormLogic.bandLabel(null))
    }
}
