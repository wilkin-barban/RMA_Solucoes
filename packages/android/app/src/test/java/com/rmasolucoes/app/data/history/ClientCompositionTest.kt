package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.SummaryBreakdownDto
import com.rmasolucoes.app.core.network.SummaryPartDto
import com.rmasolucoes.app.core.network.SummaryScheduleDto
import com.rmasolucoes.app.core.network.SummaryTotalsDto
import com.rmasolucoes.app.core.network.SummaryVisitDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.assertFalse
import org.junit.Test

/**
 * The composition of one contract's fechamento inside the «Detalhe» of the
 * «Evolução do cliente» (Android port of the web's PR #176, 01/01/2027):
 * derived from the very summary Fechamento prints — `summarizeMonth`'s
 * return, frozen snapshot included — so the two apps can never tell two
 * different stories about the same month. These are the web's own cases
 * (`client-evolution-composition.test.mjs`), value for value: the identity
 * under test is fee + visits + parts rebuilding the closing total.
 */
class ClientCompositionTest {

    private fun visit(over: SummaryVisitDto.() -> SummaryVisitDto = { this }) = SummaryVisitDto(
        id = "v1",
        date = "2026-12-05",
        start = "22:00",
        end = "06:00",
        attendance = "BILLED",
        included = false,
        amountCents = 0,
        normalMinutes = 0,
        extraMinutes = 0,
        specialMinutes = 0,
        totalMinutes = 0,
        workedMinutes = 0,
        schedule = null,
    ).over()

    private fun summary(
        visits: List<SummaryVisitDto> = emptyList(),
        parts: List<SummaryPartDto> = emptyList(),
        partsTotalCents: Long = 0,
        totalCents: Long = 0,
        breakdown: SummaryBreakdownDto.() -> SummaryBreakdownDto = { this },
    ) = MonthSummaryDto(
        contractId = "ct",
        month = "2026-12",
        state = "PAID",
        hasClosing = true,
        totals = SummaryTotalsDto(amountCents = totalCents),
        parts = parts,
        partsTotalCents = partsTotalCents,
        breakdown = SummaryBreakdownDto(
            modality = "HOURLY_FROM_FIRST_VISIT",
            retainerFeeCents = 0,
            includedVisits = 0,
            includedUsed = 0,
            workedMinutes = 0,
            excessVisits = 0,
            visits = visits,
        ).breakdown(),
    )

    @Test
    fun `an hourly month composes charged visits, a courtesy visit and parts up to the total`() {
        val composition = ClientComposition.of(
            summary(
                visits = listOf(
                    visit { copy(amountCents = 90000) },
                    visit { copy(id = "v2", amountCents = 80000) },
                    visit { copy(id = "v3", attendance = "UNBILLED_SERVICE") },
                ),
                parts = listOf(
                    SummaryPartDto(id = "p1", entryId = "v1", name = "Compressor", costCents = 30000),
                    SummaryPartDto(id = "p2", entryId = "v1", name = "Termostato", costCents = 25000),
                ),
                partsTotalCents = 55000,
                totalCents = 225000,
            ),
        )!!
        assertNull(composition.feeKind)
        assertEquals(0L, composition.feeCents)
        assertEquals(VisitCounts(charged = 2, included = 0, courtesy = 1, absence = 0), composition.visits)
        assertEquals(170000L, composition.visitsCents)
        assertEquals(2, composition.partsCount)
        assertEquals(55000L, composition.partsTotalCents)
        assertEquals(225000L, composition.totalCents)
        assertTrue("fee + visits + parts rebuilds the closing total", composition.reconciles)
    }

    @Test
    fun `a retainer month reads its fee line and counts included, excess and courtesy visits`() {
        val composition = ClientComposition.of(
            summary(
                visits = listOf(
                    visit { copy(included = true) },
                    visit { copy(id = "v2", included = true) },
                    visit { copy(id = "v3", amountCents = 40000) },
                    visit { copy(id = "v4", attendance = "UNBILLED_SERVICE") },
                ),
                parts = listOf(SummaryPartDto(id = "p1", entryId = "v3", name = "Placa", costCents = 10000)),
                partsTotalCents = 10000,
                totalCents = 130000,
            ) {
                copy(
                    modality = "RETAINER_WITH_INCLUDED_VISITS",
                    retainerFeeCents = 80000,
                    includedVisits = 2,
                    includedUsed = 2,
                    excessVisits = 1,
                )
            },
        )!!
        assertEquals(FeeKind.RETAINER, composition.feeKind)
        assertEquals(80000L, composition.feeCents)
        assertEquals(2, composition.includedVisits)
        assertEquals(2, composition.includedUsed)
        assertEquals(VisitCounts(charged = 1, included = 2, courtesy = 1, absence = 0), composition.visits)
        assertEquals(40000L, composition.visitsCents)
        assertTrue(composition.reconciles)
    }

    @Test
    fun `a fixed month reads the mensalidade line and counts an absence without money`() {
        val composition = ClientComposition.of(
            summary(
                visits = listOf(
                    visit { copy(included = true) },
                    visit { copy(id = "v2", amountCents = 30000) },
                    visit { copy(id = "v3", attendance = "ABSENCE", start = null, end = null) },
                ),
                totalCents = 180000,
            ) {
                copy(modality = "FIXED_MONTHLY", fixedFeeCents = 150000)
            },
        )!!
        assertEquals(FeeKind.FIXED, composition.feeKind)
        assertEquals(150000L, composition.feeCents)
        assertEquals(VisitCounts(charged = 1, included = 1, courtesy = 0, absence = 1), composition.visits)
        assertEquals(30000L, composition.visitsCents)
        assertEquals(0, composition.partsCount)
        assertTrue(composition.reconciles)
    }

    @Test
    fun `a composition that does not rebuild the total says so instead of hiding it`() {
        val composition = ClientComposition.of(
            summary(
                visits = listOf(visit { copy(amountCents = 10000) }),
                totalCents = 99999,
            ),
        )!!
        assertFalse(composition.reconciles)
    }

    @Test
    fun `a summary without breakdown has no composition`() {
        assertNull(ClientComposition.of(MonthSummaryDto(contractId = "ct", month = "2026-12")))
        assertNull(ClientComposition.of(MonthSummaryDto(contractId = "ct", month = "2026-12", breakdown = null)))
    }

    @Test
    fun `visit counts read in the web order with the web words`() {
        assertEquals(
            "2 cobradas · 1 cortesia",
            ClientComposition.countsLabel(VisitCounts(charged = 2, included = 0, courtesy = 1, absence = 0)),
        )
        assertEquals(
            "1 cobrada · 2 incluídas · 1 cortesia",
            ClientComposition.countsLabel(VisitCounts(charged = 1, included = 2, courtesy = 1, absence = 0)),
        )
        assertEquals(
            "1 ausência",
            ClientComposition.countsLabel(VisitCounts(charged = 0, included = 0, courtesy = 0, absence = 1)),
        )
        assertEquals(
            "",
            ClientComposition.countsLabel(VisitCounts(charged = 0, included = 0, courtesy = 0, absence = 0)),
        )
    }

    @Test
    fun `a visit reads its status the way the shared calculation reads it`() {
        val schedule = SummaryScheduleDto(
            effectiveFrom = "2026-04-01",
            normalRateCents = 10000,
            extraRateCents = 15000,
            specialRateCents = 20000,
        )
        assertEquals(
            "visita incluída na mensalidade",
            ClientComposition.visitStatus(visit { copy(included = true, schedule = schedule) }, "FIXED_MONTHLY"),
        )
        assertEquals(
            "visita incluída no abono",
            ClientComposition.visitStatus(visit { copy(included = true, schedule = schedule) }, "RETAINER_WITH_INCLUDED_VISITS"),
        )
        assertEquals(
            "sem cobrança",
            ClientComposition.visitStatus(visit { copy(attendance = "UNBILLED_SERVICE") }, "HOURLY_FROM_FIRST_VISIT"),
        )
        assertEquals(
            "sem cobrança",
            ClientComposition.visitStatus(visit { copy(attendance = "ABSENCE", start = null, end = null) }, "HOURLY_FROM_FIRST_VISIT"),
        )
        assertEquals(
            "visita extra",
            ClientComposition.visitStatus(visit { copy(schedule = schedule) }, "FIXED_MONTHLY"),
        )
        assertEquals(
            "visita cobrada",
            ClientComposition.visitStatus(visit { copy(schedule = schedule) }, "HOURLY_FROM_FIRST_VISIT"),
        )
    }

    @Test
    fun `parts cross under their visit by entry, and orphans stay out`() {
        val summary = summary(
            parts = listOf(
                SummaryPartDto(id = "p1", entryId = "v1", name = "Compressor", costCents = 30000),
                SummaryPartDto(id = "p2", entryId = "v1", name = "Termostato", costCents = 25000),
                SummaryPartDto(id = "p3", entryId = null, name = "Solta", costCents = 1000),
            ),
            partsTotalCents = 56000,
            totalCents = 56000,
        )
        val byEntry = ClientComposition.partsByEntry(summary)
        assertEquals(listOf("Compressor", "Termostato"), byEntry["v1"]!!.map { it.name })
        assertEquals(1, byEntry.size)
    }
}
