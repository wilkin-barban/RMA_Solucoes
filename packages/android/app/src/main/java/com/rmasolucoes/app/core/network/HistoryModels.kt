package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire model of one `GET /api/history` row (Fase 2, increment 3): a
 * non-DRAFT closing as the archive reads it — the same shape the web
 * panel's Histórico maps in `packages/backend/src/routes/closings.js`.
 * Totals are the server's frozen snapshot values (null while a reopened
 * draft has none); the app never recomputes them.
 */
@Serializable
data class HistoryRowDto(
    val contractId: String,
    val clientId: String,
    val clientName: String,
    val clientCnpj: String? = null,
    /** VARIABLE | FIXED_MONTHLY */
    val contractType: String,
    /** HOURLY_FROM_FIRST_VISIT | RETAINER_WITH_INCLUDED_VISITS | null */
    val billingMode: String? = null,
    /** The API month key, "2026-12". */
    val month: String,
    val closingId: String,
    /** SENT | BILLED | PAID (DRAFT only when the caller asked for it). */
    val state: String,
    val calculatedTotalCents: Long? = null,
    val totalMinutes: Long? = null,
    val invoiceNumber: String? = null,
    val invoiceTotalCents: Long? = null,
    val invoiceIssuedAt: String? = null,
    val dueDate: String? = null,
    /** pending | paid */
    val paymentStatus: String,
    val paidAt: String? = null,
    /** What was actually paid, while the closing is PAID; null otherwise (PR #176). */
    val paidAmountCents: Long? = null,
    val pixReference: String? = null,
    /** A frozen total exists, so the server can generate the internal PDF. */
    val internalPdfAvailable: Boolean = false,
    /** The frozen month's parts, each with the date of the visit it was changed in. */
    val parts: List<HistoryPartDto> = emptyList(),
)

/** One part of a history row's frozen month, crossed with its visit's date by the server. */
@Serializable
data class HistoryPartDto(
    val name: String,
    val costCents: Long? = null,
    /** ISO date of the visit the part belongs to; null when the snapshot cannot resolve it. */
    val date: String? = null,
)
