package com.rmasolucoes.app.data.holidays

import com.rmasolucoes.app.core.network.HolidayDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Parâmetros — Feriados pure logic (Fase 2, increment 5): the web
 * panel's scope labels, the operator's date reading, the year filter,
 * the form problems in the operator's words and the upsert warning.
 */
class HolidayLogicTest {

    private val holidays = listOf(
        HolidayDto("2026-12-25", "Natal", "national", enabled = true, version = 1),
        HolidayDto("2027-01-01", "Confraternização Universal", "national", enabled = true, version = 2),
        HolidayDto("2027-05-27", "Corpus Christi", "municipal", enabled = false, version = 3),
        HolidayDto("2027-09-08", "Nossa Senhora da Luz dos Pinhais", "municipal", enabled = true, version = 4),
    )

    @Test
    fun `scope labels are the web panel's`() {
        assertEquals("Nacional", HolidayLogic.scopeLabel("national"))
        assertEquals("Paraná", HolidayLogic.scopeLabel("state"))
        assertEquals("Curitiba", HolidayLogic.scopeLabel("municipal"))
    }

    @Test
    fun `dates read in the operator's format`() {
        assertEquals("25/12/2026", HolidayLogic.dateLabel("2026-12-25"))
        assertEquals("lixo", HolidayLogic.dateLabel("lixo"))
    }

    @Test
    fun `years come newest first and filter keeps the server order`() {
        assertEquals(listOf(2027, 2026), HolidayLogic.years(holidays))
        assertEquals(3, HolidayLogic.filterByYear(holidays, 2027).size)
        assertEquals("2027-01-01", HolidayLogic.filterByYear(holidays, 2027).first().date)
        assertEquals(holidays, HolidayLogic.filterByYear(holidays, null))
    }

    @Test
    fun `create problems speak in order`() {
        assertEquals(
            "Informe a data do feriado.",
            HolidayLogic.createProblem(null, dateInformed = false, name = "Natal"),
        )
        assertEquals(
            "Informe uma data válida no formato dd/mm/aaaa.",
            HolidayLogic.createProblem(null, dateInformed = true, name = "Natal"),
        )
        assertEquals(
            "Informe o nome do feriado.",
            HolidayLogic.createProblem("2027-12-25", dateInformed = true, name = "  "),
        )
        assertNull(HolidayLogic.createProblem("2027-12-25", dateInformed = true, name = "Natal"))
    }

    @Test
    fun `edit problem is only about the name`() {
        assertEquals("Informe o nome do feriado.", HolidayLogic.editProblem(""))
        assertNull(HolidayLogic.editProblem("Natal"))
    }

    @Test
    fun `an existing date is detected for the upsert warning`() {
        assertTrue(HolidayLogic.isExistingDate(holidays, "2026-12-25"))
        assertFalse(HolidayLogic.isExistingDate(holidays, "2028-12-25"))
        assertFalse(HolidayLogic.isExistingDate(holidays, null))
    }

    @Test
    fun `delete question names the holiday and the consequence`() {
        val text = HolidayLogic.deleteConfirmText(holidays[0])
        assertTrue(text.contains("Natal"))
        assertTrue(text.contains("25/12/2026"))
        assertTrue(text.contains("definitiva"))
    }

    @Test
    fun `saved notice tells the upsert apart`() {
        assertEquals("Feriado atualizado.", HolidayLogic.savedNotice(wasExistingDate = true))
        assertEquals("Feriado registrado.", HolidayLogic.savedNotice(wasExistingDate = false))
    }
}
