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
     * The web's order (V2-H08): most recent payment first. A closing still
     * waiting for payment has no date to sort by and belongs after every
     * paid one, keeping the order the API returned; the sort is stable and
     * never reshuffles rows it cannot tell apart.
     */
    fun sortByPaidAtDesc(rows: List<HistoryRowDto>): List<HistoryRowDto> =
        rows.sortedWith { left, right ->
            val a = left.paidAt?.takeIf { it.isNotBlank() } ?: ""
            val b = right.paidAt?.takeIf { it.isNotBlank() } ?: ""
            when {
                a.isEmpty() && b.isEmpty() -> 0
                a.isEmpty() -> 1
                b.isEmpty() -> -1
                else -> b.compareTo(a)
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

    /**
     * The web's «Resumo para WhatsApp» text, character for character:
     * the month in MM/AAAA, the worked time and the calculated total,
     * with "—" wherever the server has no value.
     */
    fun whatsAppSummary(row: HistoryRowDto): String {
        val total = row.totalMinutes?.let { hoursLabel(it) } ?: "—"
        val money = row.calculatedTotalCents?.let { BrFormat.brl(it) } ?: "—"
        return "Fechamento ${monthShort(row.month)} · ${row.clientName}\nTotal $total · $money"
    }
}
