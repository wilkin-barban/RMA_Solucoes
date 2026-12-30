package com.rmasolucoes.app.data.entries

import com.rmasolucoes.app.core.network.EntryDto
import com.rmasolucoes.app.core.network.EntryMaterialDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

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
    fun futureVisitAsksOnlyAfterTodayWithTheWebSentence() {
        val today = LocalDate.of(2026, 12, 26)
        val draft = EntryDraft(dateBr = "05/01/2027", start = "08:00", end = "17:00")
        assertEquals(
            "A data deste atendimento está no futuro: 05/01/2027, depois de hoje (26/12/2026). " +
                "Lançamentos costumam registrar atendimentos já realizados; confira a data. Salvar mesmo assim?",
            EntryFormLogic.futureVisitMessage(draft, null, today),
        )
        assertNull(EntryFormLogic.futureVisitMessage(draft.copy(dateBr = "26/12/2026"), null, today))
        assertNull(EntryFormLogic.futureVisitMessage(draft.copy(dateBr = "24/12/2026"), null, today))
        assertNull(EntryFormLogic.futureVisitMessage(draft.copy(dateBr = "31/02/2027"), null, today))
    }

    @Test
    fun futureVisitIsNotReaskedForAnUnchangedEdit() {
        val today = LocalDate.of(2026, 12, 26)
        val stored = EntryDto(
            id = "e1", clientUuid = "u1", contractId = "c1", date = "2027-01-05",
            attendance = "BILLED", start = "08:00", end = "17:00",
        )
        val draft = EntryFormLogic.draftFrom(stored)
        assertNull(EntryFormLogic.futureVisitMessage(draft, stored, today))
        val moved = draft.copy(dateBr = "06/01/2027")
        assertTrue(EntryFormLogic.futureVisitMessage(moved, stored, today) != null)
    }

    @Test
    fun futureAbsenceAlsoAsks() {
        val today = LocalDate.of(2026, 12, 26)
        val draft = EntryDraft(dateBr = "05/01/2027", attendance = "ABSENCE", start = "", end = "")
        assertTrue(EntryFormLogic.futureVisitMessage(draft, null, today) != null)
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
    fun equalStartAndEndIsAValidationErrorFromTheStart() {
        // H5 (auditoria Android 30/12/2026): never a «24 h» confirmation —
        // the form names the error in the server's own words before any
        // dialog, exactly what equal_start_end answers after two wasted
        // confirmations today.
        val draft = EntryDraft(dateBr = "02/12/2026", start = "08:00", end = "08:00")
        assertEquals(
            "O início e o fim da visita são o mesmo horário (08:00).",
            EntryFormLogic.validationError(draft, fixedMonthly = false),
        )
        assertNull(EntryFormLogic.toInput(draft, "ct-1", fixedMonthly = false))
        // A real night shift keeps validating: different times, wrapping
        // past midnight, are not the error.
        val night = EntryDraft(dateBr = "02/12/2026", start = "22:00", end = "06:00")
        assertNull(EntryFormLogic.validationError(night, fixedMonthly = false))
        // An absence has no window to compare.
        val absence = EntryDraft(dateBr = "02/12/2026", attendance = "ABSENCE", start = "", end = "")
        assertNull(EntryFormLogic.validationError(absence, fixedMonthly = false))
    }

    @Test
    fun treatmentErrorStandsAloneForTheInlineMessage() {
        val fixed = EntryDraft(dateBr = "02/12/2026")
        assertEquals(
            "Selecione se o atendimento está incluído na mensalidade ou é extra.",
            EntryFormLogic.treatmentError(fixed, fixedMonthly = true),
        )
        assertNull(EntryFormLogic.treatmentError(fixed.copy(chargeTreatment = "INCLUDED"), fixedMonthly = true))
        assertNull(EntryFormLogic.treatmentError(fixed, fixedMonthly = false))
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

    // -- Audit H-04: the masks own the cursor -----------------------------

    private fun typeWith(mask: (String, Int) -> EntryFormLogic.MaskedText, digits: String): String {
        var text = ""
        var cursor = 0
        for (digit in digits) {
            val raw = text.substring(0, cursor) + digit + text.substring(cursor)
            val masked = mask(raw, cursor + 1)
            text = masked.text
            cursor = masked.cursor
        }
        return text
    }

    @Test
    fun typedDigitsNeverPermuteInTheMasks() {
        // The audit's exact sequences, typed digit by digit the way a
        // keyboard delivers them: «2130» once became «21:03».
        assertEquals("21:30", typeWith(EntryFormLogic::maskTimeWithCursor, "2130"))
        assertEquals("02/12/2026", typeWith(EntryFormLogic::maskDateWithCursor, "02122026"))
        assertEquals("07/01/2027", typeWith(EntryFormLogic::maskDateWithCursor, "07012027"))
    }

    @Test
    fun maskCursorFollowsTheDigitsAcrossEdits() {
        // Deleting the last digit of a complete time keeps the rest put.
        val afterDelete = EntryFormLogic.maskTimeWithCursor("21:3", 4)
        assertEquals("21:3", afterDelete.text)
        assertEquals(4, afterDelete.cursor)
        // Inserting a digit in the middle shifts the tail, never swaps it.
        val inserted = EntryFormLogic.maskDateWithCursor("02/912/2026", 4)
        assertEquals("02/91/2202", inserted.text)
        assertEquals(4, inserted.cursor)
        // Extra digits past the mask's capacity are dropped, cursor last.
        val overflow = EntryFormLogic.maskTimeWithCursor("21:309", 6)
        assertEquals("21:30", overflow.text)
        assertEquals(5, overflow.cursor)
    }

    @Test
    fun equalStartAndEndIsAnnouncedAsNextDay() {
        // Audit H-08: start == end is a 24 h window ending the NEXT day;
        // the confirmation used to claim «do mesmo dia».
        val draft = EntryDraft(dateBr = "02/12/2026", start = "08:00", end = "08:00")
        val message = EntryFormLogic.longVisitMessage(draft, null)
        assertTrue(message!!.contains("24:00 brutas"))
        assertTrue(message.contains("do dia seguinte (03/12/2026)"))
    }
}
