package com.rmasolucoes.app.data.history

/**
 * The «Evolução do cliente» chart geometry — the Android mirror of the
 * web's `evolutionBars` (Visão geral, Modelo B): one bar per month of the
 * same [ClientTotals] summary the «Acumulado do cliente» card prints, so
 * the views cannot disagree to the cent. Heights are proportional to the
 * largest month; a non-zero month always keeps a visible sliver, like the
 * web's 3 px floor over its 130 px plot.
 */
data class EvolutionBar(
    val month: String,
    val totalCents: Long,
    val paidCents: Long,
    /** Share of the plot height, 0f..1f; 0f only when the month totals zero. */
    val heightFraction: Float,
) {
    val pendingCents: Long get() = totalCents - paidCents
}

object ClientEvolution {

    /** The web plot's floor: 3 px over 130 px. */
    const val MIN_FRACTION: Float = 3f / 130f

    fun bars(totals: ClientTotals): List<EvolutionBar> {
        val maxCents = maxOf(totals.months.maxOfOrNull { it.totalCents } ?: 1L, 1L)
        return totals.months.map { bucket ->
            EvolutionBar(
                month = bucket.month,
                totalCents = bucket.totalCents,
                paidCents = bucket.paidCents,
                heightFraction = if (bucket.totalCents > 0) {
                    maxOf(MIN_FRACTION, bucket.totalCents.toFloat() / maxCents.toFloat())
                } else {
                    0f
                },
            )
        }
    }

    /** The breakdown of one month: its contracts, largest first (the order [ClientTotals] keeps). */
    fun breakdown(totals: ClientTotals, month: String): ClientMonthTotal? =
        totals.months.firstOrNull { it.month == month }

    /** "2026-12" -> "12/2026", the web chart's own month reading. */
    fun monthShortLabel(monthKey: String): String =
        if (monthKey.length >= 7) "${monthKey.substring(5, 7)}/${monthKey.substring(0, 4)}" else monthKey

    /** The closing state as the breakdown prints it: SENT | BILLED | PAID. */
    fun stateLabel(state: String): String = when (state) {
        "SENT" -> "Enviado"
        "BILLED" -> "Faturado"
        "PAID" -> "Pago"
        "DRAFT" -> "Rascunho"
        else -> state
    }
}
