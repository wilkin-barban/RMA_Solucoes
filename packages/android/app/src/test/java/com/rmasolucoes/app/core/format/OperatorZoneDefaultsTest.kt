package com.rmasolucoes.app.core.format

import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.feature.wizards.ClientWizardUiState
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.TimeZone

/**
 * B-A2: the business-date defaults read the operator's day
 * (America/Sao_Paulo), never the device's. Each test first moves the
 * JVM default zone to one whose calendar date provably differs from
 * the operator's today — UTC+14 (Kiritimati) and UTC-11 (Midway) are
 * 25 hours apart, so at least one of them always disagrees with
 * São Paulo — and then checks the defaults still land on the
 * operator's date. If a default ever falls back to the system zone,
 * these tests fail on any day, at any hour. The default zone is
 * restored after every test.
 */
class OperatorZoneDefaultsTest {

    private lateinit var originalZone: TimeZone
    private lateinit var operatorToday: LocalDate
    private lateinit var deviceToday: LocalDate

    @Before
    fun setUp() {
        originalZone = TimeZone.getDefault()
        operatorToday = LocalDate.now(BrFormat.OPERATOR_ZONE)
        val foreign = listOf("Pacific/Kiritimati", "Pacific/Midway", "Pacific/Auckland", "America/New_York")
            .map { ZoneId.of(it) }
            .first { LocalDate.now(it) != operatorToday }
        TimeZone.setDefault(TimeZone.getTimeZone(foreign))
        deviceToday = LocalDate.now()
        // Sanity: the device zone really moved, or the test proves nothing.
        assertEquals(LocalDate.now(foreign), deviceToday)
        assertNotEquals(operatorToday, deviceToday)
    }

    @After
    fun tearDown() {
        TimeZone.setDefault(originalZone)
    }

    @Test
    fun blankEntryDraftDefaultsToTheOperatorsToday() {
        val month = YearMonth.from(operatorToday).toString()
        val draft = EntryFormLogic.blankDraft(month)
        assertEquals(EntryFormLogic.formatDateBr(operatorToday.toString()), draft.dateBr)
    }

    @Test
    fun wizardRateFormDefaultsToTheOperatorsToday() {
        val form = ClientWizardUiState.defaultRateForm()
        assertEquals(EntryFormLogic.formatDateBr(operatorToday.toString()), form.effectiveFrom.text)
    }

    @Test
    fun cachedAtLabelReadsInTheOperatorsZone() {
        val label = BrFormat.cachedAtLabel(System.currentTimeMillis())
        // The label opens with the calendar day: the operator's day must
        // open it, and the device's (a different date, by construction)
        // must not.
        val operatorDay = "%02d/%02d".format(operatorToday.dayOfMonth, operatorToday.monthValue)
        val deviceDay = "%02d/%02d".format(deviceToday.dayOfMonth, deviceToday.monthValue)
        assertTrue(label.startsWith(operatorDay))
        assertTrue(!label.startsWith(deviceDay))
    }
}
