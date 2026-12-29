package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.HistoryRowDto

/**
 * The Histórico filter set, mirroring the web panel's fields one to one:
 * free client text (name or CNPJ), the hidden client filter set by
 * «Histórico do cliente», contract, year, month, contract type and
 * payment status. Empty means «Todos» and never reaches the API.
 */
data class HistoryFilters(
    val client: String = "",
    val clientId: String? = null,
    val contractId: String? = null,
    val year: String = "",
    /** "" or "01".."12". */
    val month: String = "",
    /** "" | VARIABLE | FIXED_MONTHLY */
    val contractType: String = "",
    /** "" | pending | paid */
    val paymentStatus: String = "",
) {
    val isBlank: Boolean
        get() = client.isBlank() && clientId == null && contractId == null &&
            year.isBlank() && month.isBlank() && contractType.isBlank() && paymentStatus.isBlank()
}

/**
 * Pure Histórico logic (Fase 2, increment 3): the web panel's own rules,
 * ported — the query the API receives, the year the form accepts, the
 * payment-date order of `historyOrder.js`, the contract type label of
 * `contractLabel.js` and the WhatsApp summary text of `History.jsx`.
 * Nothing here computes money: totals are the server's, only formatted.
 */
object HistoryLogic {

    /** The web form's own sentence for a malformed year. */
    const val INVALID_YEAR_MESSAGE = "Informe um ano com quatro dígitos."

    private val YEAR_SHAPE = Regex("^[1-9]\\d{3}$")

    /** The year error to show, or null when the field may go to the API. */
    fun yearError(year: String): String? =
        if (year.isBlank() || YEAR_SHAPE.matches(year.trim())) null else INVALID_YEAR_MESSAGE

    /**
     * The query parameters of `GET /api/history`: only the set filters,
     * the client text trimmed. `clientLabel` is a web UI-only concern and
     * has no place here — the label lives in the screen state.
     */
    fun queryMap(filters: HistoryFilters): Map<String, String> {
        val query = LinkedHashMap<String, String>()
        filters.client.trim().takeIf { it.isNotEmpty() }?.let { query["client"] = it }
        filters.clientId?.let { query["clientId"] = it }
        filters.contractId?.let { query["contractId"] = it }
        filters.year.trim().takeIf { it.isNotEmpty() }?.let { query["year"] = it }
        filters.month.takeIf { it.isNotEmpty() }?.let { query["month"] = it }
        filters.contractType.takeIf { it.isNotEmpty() }?.let { query["contractType"] = it }
        filters.paymentStatus.takeIf { it.isNotEmpty() }?.let { query["paymentStatus"] = it }
        return query
    }

    /** The read-cache key of one filter set: its own query, spelled out. */
    fun cacheKey(filters: HistoryFilters): String =
        queryMap(filters).entries.joinToString("&") { (key, value) -> "$key=$value" }
            .ifEmpty { "all" }

    /**
     * The web's order (D4, Santa Clara review 29/12/2026): competence
     * descending — the most recent month first, because that is the month
     * that needs the operator's attention. It replaces V2-H08 (payment
     * date descending, unpaid months last), which buried the current
     * unpaid month at the bottom. Inside one month, paid closings come
     * before pending ones by payment date descending; rows the comparator
     * cannot tell apart keep the API's order (the sort is stable).
     */
    fun sortByCompetenceDesc(rows: List<HistoryRowDto>): List<HistoryRowDto> =
        rows.sortedWith { left, right ->
            val byMonth = right.month.compareTo(left.month)
            if (byMonth != 0) {
                byMonth
            } else {
                val a = left.paidAt?.takeIf { it.isNotBlank() } ?: ""
                val b = right.paidAt?.takeIf { it.isNotBlank() } ?: ""
                when {
                    a.isEmpty() && b.isEmpty() -> 0
                    a.isEmpty() -> 1
                    b.isEmpty() -> -1
                    else -> b.compareTo(a)
                }
            }
        }

    /** The web's `contractTypeLabel` for an archive row. */
    fun typeLabel(row: HistoryRowDto): String = when {
        row.contractType == "FIXED_MONTHLY" -> "Mensal fixo"
        row.billingMode == "RETAINER_WITH_INCLUDED_VISITS" -> "Abono"
        row.billingMode == "HOURLY_FROM_FIRST_VISIT" -> "Por hora"
        row.contractType == "VARIABLE" -> "Variável"
        else -> row.contractType
    }

    /** The web's `hours`: 450 -> "07h30". */
    fun hoursLabel(totalMinutes: Long): String =
        "%02dh%02d".format(totalMinutes / 60, totalMinutes % 60)

    /** An ISO date or datetime read as the typed day: "07/12/2026", or "—". */
    fun dateBr(value: String?): String {
        val day = value?.take(10) ?: return "—"
        val parts = day.split("-")
        return if (parts.size == 3) "${parts[2]}/${parts[1]}/${parts[0]}" else "—"
    }

    /** "12/2026" from the API month key, as the web's `monthLabel`. */
    fun monthShort(monthKey: String): String {
        val parts = monthKey.split("-")
        return if (parts.size == 2) "${parts[1]}/${parts[0]}" else monthKey
    }

    /** "05/12" from an ISO date, the day a WhatsApp part line names. */
    fun dayMonth(iso: String?): String? {
        val day = iso?.take(10) ?: return null
        val parts = day.split("-")
        return if (parts.size == 3) "${parts[2]}/${parts[1]}" else null
    }

    /**
     * The «Resumo para WhatsApp» text: the month in MM/AAAA, the worked time
     * and the calculated total, with "—" wherever the server has no value.
     * Below them, each of the month's parts is named with its own value and
     * the day of the visit it was changed in — the same itemized reading the
     * Fechamento summary gives — in this text's compact style: one line per
     * part, and no part lines at all when the month had none. A part whose
     * day the snapshot could not resolve keeps its line without the day.
     */
    fun whatsAppSummary(row: HistoryRowDto): String {
        val total = row.totalMinutes?.let { hoursLabel(it) } ?: "—"
        val money = row.calculatedTotalCents?.let { BrFormat.brl(it) } ?: "—"
        val lines = mutableListOf("Fechamento ${monthShort(row.month)} · ${row.clientName}", "Total $total · $money")
        row.parts.forEach { part ->
            val value = part.costCents?.let { BrFormat.brl(it) } ?: "—"
            val day = dayMonth(part.date)?.let { " (visita de $it)" } ?: ""
            lines += "Peça ${part.name} — $value$day"
        }
        return lines.joinToString("\n")
    }
}
