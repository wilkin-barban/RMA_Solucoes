package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for the Dashboard slice of the API (Fase 1, increment 2). Every
 * shape mirrors the real backend answers verified against the routes:
 * `GET /api/contracts`, `GET /api/clients`,
 * `GET /api/contracts/:id/months/:month/summary`, `GET /api/support/radar`,
 * `GET /api/inbox` and the public `GET /api/app/latest-release` (Fase 0.4).
 * Money always arrives as integer cents computed by the server; the app
 * never recalculates it.
 */

@Serializable
data class ContractDto(
    val id: String,
    val clientId: String,
    val billingMode: String,
    val contractType: String,
    val includedVisits: Int = 0,
    val retainerFeeCents: Long = 0,
    val monthlyFeeCents: Long = 0,
    val active: Boolean = true,
    /** The server's payment term in days (Fase 2, increment 2 shows and edits it). */
    val paymentTermDays: Int = 30,
    /** Creation instant from the list answer; the create answer omits it. */
    val createdAt: String? = null,
)

@Serializable
data class ClientDto(
    val id: String,
    val name: String,
    val cnpj: String? = null,
    // Santa Clara D2: optional contact fields. Defaults keep older payloads and
    // older cached snapshots decoding unchanged.
    val endereco: String? = null,
    val whatsapp: String? = null,
)

@Serializable
data class SummaryTotalsDto(
    val amountCents: Long = 0,
    /** Band minutes of the month (Fechamento reads them; the Dashboard does not). */
    val normalMinutes: Int = 0,
    val extraMinutes: Int = 0,
    val specialMinutes: Int = 0,
    val totalMinutes: Int = 0,
)

@Serializable
data class SummaryEntryRefDto(
    val id: String,
    /** The visit's day (ISO), so the month's parts can be read under their visit. */
    val date: String? = null,
)

/** One part of the month in the summary: its name and the server's cost. */
@Serializable
data class SummaryPartDto(
    val id: String,
    val entryId: String? = null,
    val equipmentId: String? = null,
    val name: String,
    val costCents: Long = 0,
)

@Serializable
data class SummaryBreakdownDto(
    val modality: String? = null,
    val includedVisits: Int = 0,
    val includedUsed: Int = 0,
    /** Retainer contracts: visits past the included quota (Fechamento detail). */
    val excessVisits: Int = 0,
    val workedMinutes: Int = 0,
    val retainerFeeCents: Long? = null,
    val fixedFeeCents: Long? = null,
    /**
     * The month's calculated visits, as the server's `summarizeMonth`
     * leaves them (frozen inside the snapshot once the closing leaves
     * DRAFT). The web's composition of the «Detalhe» reads them since
     * PR #176; the enriched client detail reads them here too.
     */
    val visits: List<SummaryVisitDto> = emptyList(),
)

/** The vigência a calculated visit was billed under; null when none applied. */
@Serializable
data class SummaryScheduleDto(
    val effectiveFrom: String? = null,
    val normalRateCents: Long = 0,
    val extraRateCents: Long = 0,
    val specialRateCents: Long = 0,
)

/**
 * One calculated visit of the month summary: its day and window, how the
 * calculator left it (attendance, inclusion, its own amount in cents) and
 * the band minutes behind that amount. Money is the server's; the app
 * only counts and prints it.
 */
@Serializable
data class SummaryVisitDto(
    val id: String,
    val date: String? = null,
    val start: String? = null,
    val end: String? = null,
    /** BILLED | UNBILLED_SERVICE | ABSENCE */
    val attendance: String? = null,
    val included: Boolean = false,
    val amountCents: Long = 0,
    val normalMinutes: Int = 0,
    val extraMinutes: Int = 0,
    val specialMinutes: Int = 0,
    val totalMinutes: Int = 0,
    val workedMinutes: Int = 0,
    val schedule: SummaryScheduleDto? = null,
)

@Serializable
data class MonthSummaryDto(
    val contractId: String,
    val month: String,
    val state: String? = null,
    val hasClosing: Boolean = false,
    val totals: SummaryTotalsDto = SummaryTotalsDto(),
    val entries: List<SummaryEntryRefDto> = emptyList(),
    /** The month's parts and their total (already inside totals.amountCents). */
    val partsTotalCents: Long = 0,
    val parts: List<SummaryPartDto> = emptyList(),
    val breakdown: SummaryBreakdownDto? = null,
)

@Serializable
data class RadarItemDto(
    val code: String,
    val clientId: String? = null,
    val contractId: String? = null,
    val month: String? = null,
    val until: String? = null,
)

@Serializable
data class RadarDto(
    val items: List<RadarItemDto> = emptyList(),
    val total: Int = 0,
)

@Serializable
data class InboxItemDto(
    val id: String,
    val kind: String,
    val level: String,
    val title: String,
    val message: String,
    val closingId: String? = null,
    val contractId: String? = null,
    val clientId: String? = null,
    val month: String? = null,
    val clientOrigin: String? = null,
    val createdAt: String,
    val readAt: String? = null,
)

@Serializable
data class InboxPageDto(
    val items: List<InboxItemDto> = emptyList(),
    val unreadCount: Int = 0,
)

/** Fase 0.4: every field is null while no release is published. */
@Serializable
data class LatestReleaseDto(
    val versionName: String? = null,
    val versionCode: Int? = null,
    val downloadUrl: String? = null,
    val apkSizeBytes: Long? = null,
    val sha256: String? = null,
    val publishedAt: String? = null,
    val notes: String? = null,
    val minSupportedVersionCode: Int? = null,
)
