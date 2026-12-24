package com.rmasolucoes.app.data.entries

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The hero composition line (approved study of 24/12/2026, variant c):
 * the month total must reconcile on screen — Total = fee + visits +
 * parts, to the cent — and the line must stay out of the way when the
 * cards already explain the total.
 */
class MonthCompositionTest {

    private fun monthData(
        totalCents: Long,
        partsTotalCents: Long = 0,
        fixedFeeCents: Long? = null,
        retainerFeeCents: Long? = null,
    ) = EntriesMonthData(
        contractId = "ct-1",
        clientId = "cl-1",
        clientName = "Cliente Tutorial 2 - Por Hora",
        contractLabel = "Contrato por hora",
        fixedMonthly = fixedFeeCents != null,
        month = "2026-12",
        items = emptyList(),
        totalCents = totalCents,
        partsTotalCents = partsTotalCents,
        fixedFeeCents = fixedFeeCents,
        retainerFeeCents = retainerFeeCents,
    )

    @Test
    fun hourlyWithPartsExplainsTheDifference() {
        // The V2 case: cards 880,00 + 610,00 + 700,00; total 2.289,90.
        val segments = MonthComposition.segments(
            totalCents = 228_990, partsTotalCents = 9_990,
            fixedFeeCents = null, retainerFeeCents = null,
        )
        assertEquals(
            listOf(
                MonthComposition.Segment("Visitas", 219_000),
                MonthComposition.Segment("Peças", 9_990),
            ),
            segments,
        )
        assertEquals(228_990L, segments.sumOf { it.cents })
        assertEquals(
            "Visitas R$ 2.190,00 · Peças R$ 99,90",
            MonthComposition.line(monthData(totalCents = 228_990, partsTotalCents = 9_990)),
        )
    }

    @Test
    fun hourlyWithoutPartsHasNoLine() {
        assertTrue(
            MonthComposition.segments(
                totalCents = 219_000, partsTotalCents = 0,
                fixedFeeCents = null, retainerFeeCents = null,
            ).isEmpty(),
        )
        assertNull(MonthComposition.line(monthData(totalCents = 219_000)))
    }

    @Test
    fun abonoWithAnIncludedVisitAndAPartStillReconciles() {
        // The included visit charges R$ 0,00, but its part always counts:
        // Visitas is 0 and drops out; fee + parts must still close the total.
        val segments = MonthComposition.segments(
            totalCents = 159_990, partsTotalCents = 9_990,
            fixedFeeCents = null, retainerFeeCents = 150_000,
        )
        assertEquals(
            listOf(
                MonthComposition.Segment("Abono", 150_000),
                MonthComposition.Segment("Peças", 9_990),
            ),
            segments,
        )
        assertEquals(159_990L, segments.sumOf { it.cents })
    }

    @Test
    fun fixedMonthlyShowsFeeVisitsAndParts() {
        val segments = MonthComposition.segments(
            totalCents = 155_000, partsTotalCents = 5_000,
            fixedFeeCents = 100_000, retainerFeeCents = null,
        )
        assertEquals(
            listOf(
                MonthComposition.Segment("Mensalidade", 100_000),
                MonthComposition.Segment("Visitas", 50_000),
                MonthComposition.Segment("Peças", 5_000),
            ),
            segments,
        )
        assertEquals(155_000L, segments.sumOf { it.cents })
    }

    @Test
    fun fixedMonthlyWithoutPartsStillExplainsTheFee() {
        // The fee is in no card either: the gap exists even with no parts.
        val segments = MonthComposition.segments(
            totalCents = 130_000, partsTotalCents = 0,
            fixedFeeCents = 100_000, retainerFeeCents = null,
        )
        assertEquals(
            listOf(
                MonthComposition.Segment("Mensalidade", 100_000),
                MonthComposition.Segment("Visitas", 30_000),
            ),
            segments,
        )
    }

    @Test
    fun anOldSnapshotWithoutTheNewFieldsShowsNoLine() {
        // Defaults of the serializable snapshot: the pre-change shape.
        val data = EntriesMonthData(
            contractId = "ct-1", clientId = "cl-1", clientName = "Mercado Bom Dia",
            contractLabel = "Contrato por hora", fixedMonthly = false,
            month = "2026-12", items = emptyList(), totalCents = 219_000,
        )
        assertEquals(0L, data.partsTotalCents)
        assertNull(data.fixedFeeCents)
        assertNull(data.retainerFeeCents)
        assertNull(MonthComposition.line(data))
    }
}
