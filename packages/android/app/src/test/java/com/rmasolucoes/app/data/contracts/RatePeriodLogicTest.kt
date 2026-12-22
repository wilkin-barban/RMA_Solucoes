package com.rmasolucoes.app.data.contracts

import com.rmasolucoes.app.core.network.RateDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Which vigência is in force (organization remediation, 21/12/2026):
 * the reading behind the single-contract band's «vigente desde» in
 * Lançamentos/Fechamento and the client detail's «Vigência atual
 * desde». A vigência that starts mid-month is that month's current
 * one; one that ended before the month never is.
 */
class RatePeriodLogicTest {

    private fun rate(id: String, from: String, to: String? = null) = RateDto(
        id = id,
        contractId = "ct-1",
        effectiveFrom = from,
        effectiveTo = to,
        normalStart = "08:00",
        normalEnd = "18:00",
        extraEnd = "22:00",
        normalRateCents = 20_000,
        extraRateCents = 28_600,
        specialRateCents = 33_000,
    )

    @Test
    fun `an open rate covering the whole month is the month's rate`() {
        val rates = listOf(rate("r1", "2026-01-01"))
        assertEquals("r1", RateFormLogic.rateCoveringMonth(rates, "2026-12")?.id)
    }

    @Test
    fun `a rate starting mid-month is the month's rate`() {
        val rates = listOf(rate("r1", "2026-12-15"))
        assertEquals("r1", RateFormLogic.rateCoveringMonth(rates, "2026-12")?.id)
    }

    @Test
    fun `the newest of two rates touching the month wins`() {
        val rates = listOf(
            rate("old", "2026-01-01", "2026-12-14"),
            rate("new", "2026-12-15"),
        )
        assertEquals("new", RateFormLogic.rateCoveringMonth(rates, "2026-12")?.id)
    }

    @Test
    fun `a rate ended before the month does not cover it`() {
        val rates = listOf(rate("r1", "2026-01-01", "2026-11-30"))
        assertNull(RateFormLogic.rateCoveringMonth(rates, "2026-12"))
    }

    @Test
    fun `a rate starting after the month does not cover it`() {
        val rates = listOf(rate("r1", "2027-01-01"))
        assertNull(RateFormLogic.rateCoveringMonth(rates, "2026-12"))
    }

    @Test
    fun `no rates means no covering rate`() {
        assertNull(RateFormLogic.rateCoveringMonth(emptyList(), "2026-12"))
        assertNull(RateFormLogic.rateCoveringDate(emptyList(), "2026-12-10"))
    }

    @Test
    fun `covering date respects the end date boundary`() {
        val rates = listOf(
            rate("old", "2026-01-01", "2026-12-14"),
            rate("new", "2026-12-15"),
        )
        assertEquals("old", RateFormLogic.rateCoveringDate(rates, "2026-12-14")?.id)
        assertEquals("new", RateFormLogic.rateCoveringDate(rates, "2026-12-15")?.id)
        assertNull(RateFormLogic.rateCoveringDate(rates, "2025-12-31"))
    }
}
