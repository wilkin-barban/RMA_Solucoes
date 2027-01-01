package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.SummaryPartDto
import com.rmasolucoes.app.core.network.SummaryVisitDto
import com.rmasolucoes.app.data.entries.EntryFormLogic

/** Whether the month's fee line is a fixed mensalidade or a retainer's abono. */
enum class FeeKind { FIXED, RETAINER }

/** The month's visits counted the way the calculator leaves them. */
data class VisitCounts(
    val charged: Int,
    val included: Int,
    val courtesy: Int,
    val absence: Int,
)

/**
 * The composition of one contract's fechamento for the enriched «Detalhe»
 * (Android port of the web's PR #176, 01/01/2027): the compact lines of the
 * same month summary Fechamento prints — `summarizeMonth`'s return, frozen
 * snapshot included — never a second account. A visit is counted the way
 * the calculator leaves it: charged (BILLED outside the quota), included
 * (the fee already pays it), courtesy (sem cobrança) or an absence; only
 * charged visits carry money, because the calculator zeroes the others, so
 * fee + visits + parts rebuild the closing total to the cent. The
 * [reconciles] flag carries that identity instead of assuming it, the same
 * honesty the web's `BillingBreakdown` prints when its lines disagree with
 * the total.
 */
data class ClosingComposition(
    val modality: String?,
    val feeKind: FeeKind?,
    val feeCents: Long,
    val includedVisits: Int,
    val includedUsed: Int,
    val visits: VisitCounts,
    val visitsCents: Long,
    val partsCount: Int,
    val partsTotalCents: Long,
    val totalCents: Long,
    val reconciles: Boolean,
)

object ClientComposition {

    /** The web's `closingComposition`, line for line; null without a breakdown. */
    fun of(summary: MonthSummaryDto): ClosingComposition? {
        val breakdown = summary.breakdown ?: return null
        var charged = 0
        var included = 0
        var courtesy = 0
        var absence = 0
        var visitsCents = 0L
        for (visit in breakdown.visits) {
            visitsCents += visit.amountCents
            when {
                visit.included -> included += 1
                visit.attendance == "BILLED" -> charged += 1
                visit.attendance == "ABSENCE" -> absence += 1
                else -> courtesy += 1
            }
        }
        val feeKind = when (breakdown.modality) {
            "FIXED_MONTHLY" -> FeeKind.FIXED
            "RETAINER_WITH_INCLUDED_VISITS" -> FeeKind.RETAINER
            else -> null
        }
        val feeCents = when (feeKind) {
            FeeKind.FIXED -> breakdown.fixedFeeCents ?: 0
            FeeKind.RETAINER -> breakdown.retainerFeeCents ?: 0
            null -> 0L
        }
        val partsTotalCents = summary.partsTotalCents
        val totalCents = summary.totals.amountCents
        return ClosingComposition(
            modality = breakdown.modality,
            feeKind = feeKind,
            feeCents = feeCents,
            includedVisits = breakdown.includedVisits,
            includedUsed = breakdown.includedUsed,
            visits = VisitCounts(charged, included, courtesy, absence),
            visitsCents = visitsCents,
            partsCount = summary.parts.size,
            partsTotalCents = partsTotalCents,
            totalCents = totalCents,
            reconciles = feeCents + visitsCents + partsTotalCents == totalCents,
        )
    }

    /** The month's parts crossed under their own visit, by entry; orphans stay out. */
    fun partsByEntry(summary: MonthSummaryDto): Map<String, List<SummaryPartDto>> =
        summary.parts.filter { it.entryId != null }.groupBy { it.entryId!! }

    /** «2 cobradas · 1 cortesia» — the web's counts, in the web's order and words. */
    fun countsLabel(counts: VisitCounts): String {
        fun label(count: Int, one: String, many: String) =
            "$count ${if (count == 1) one else many}"
        return listOfNotNull(
            if (counts.charged > 0) label(counts.charged, "cobrada", "cobradas") else null,
            if (counts.included > 0) label(counts.included, "incluída", "incluídas") else null,
            if (counts.courtesy > 0) label(counts.courtesy, "cortesia", "cortesia") else null,
            if (counts.absence > 0) label(counts.absence, "ausência", "ausências") else null,
        ).joinToString(" · ")
    }

    /**
     * How one visit reads under the contract's modality — the web's shared
     * `VisitCalculation` status, word for word: an inclusion reads as the
     * mensalidade or the abono depending on the modality, an unbilled
     * attendance (a courtesy service, an absence) reads «sem cobrança», and
     * a billed visit outside the quota is an «extra» only for a fixed
     * contract; every other billed visit is simply «cobrada».
     */
    fun visitStatus(visit: SummaryVisitDto, modality: String?): String {
        val fixed = modality == "FIXED_MONTHLY"
        return when {
            visit.included -> if (fixed) "visita incluída na mensalidade" else "visita incluída no abono"
            visit.attendance != null && visit.attendance != "BILLED" -> "sem cobrança"
            fixed -> "visita extra"
            else -> "visita cobrada"
        }
    }

    /**
     * The note a visit without an applied vigência carries instead of its
     * value — the web's `VisitCalculation` closing line; null when a
     * vigência applies and the visit has a value to print.
     */
    fun visitNote(visit: SummaryVisitDto, modality: String?): String? {
        if (visit.schedule != null) return null
        return if (visit.included) {
            if (modality == "FIXED_MONTHLY") {
                "Sem tarifa adicional: esta visita está incluída na mensalidade."
            } else {
                "Sem tarifa adicional: esta visita está incluída no abono."
            }
        } else {
            "Nenhuma vigência aplicada a esta visita."
        }
    }

    /** «05/12/2026 · 22:00–06:00 · 8:00 registradas — visita cobrada». */
    fun visitHeadline(visit: SummaryVisitDto, modality: String?): String {
        val date = visit.date?.let { dateLabel(it) } ?: "—"
        val window = "${visit.start ?: "—"}–${visit.end ?: "—"}"
        val worked = if (visit.workedMinutes > 0) {
            " · ${EntryFormLogic.durationLabel(visit.workedMinutes)} registradas"
        } else {
            ""
        }
        return "$date · $window$worked — ${visitStatus(visit, modality)}"
    }

    /** An ISO date or datetime as «dd/mm/aaaa»; null stays null. */
    fun dateLabel(iso: String?): String? {
        if (iso.isNullOrBlank()) return null
        return EntryFormLogic.formatDateBr(iso.take(10))
    }
}
