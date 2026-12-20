package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for Contratos, Vigências and Equipamentos (Fase 2,
 * increment 2), mirroring the real backend contract in
 * `packages/backend/src/routes/resources.js` and the shared schemas in
 * `packages/contracts`:
 *
 * - A contract is one commercial modality. `contractType` is VARIABLE or
 *   FIXED_MONTHLY; a VARIABLE contract bills HOURLY_FROM_FIRST_VISIT or
 *   by RETAINER_WITH_INCLUDED_VISITS (monthly fee — the «abono» — plus a
 *   quota of included visits). The shared schema is a discriminated
 *   union: an hourly-shaped contract must carry includedVisits = 0 and
 *   retainerFeeCents = 0, and a fixed contract always rides the hourly
 *   shape with its own monthlyFeeCents. The form logic builds exactly
 *   that, so a fixed contract can never inherit a hidden retainer mode
 *   (the web's historical bug, PR #45).
 * - A vigência (rate schedule) is the contract's price history: bands
 *   (Normal/Extra/Especial) with their clock limits and the meal pauses.
 *   GET answers the flat [RateDto]; the create route answers the shared
 *   schema's nested shape instead, so creation returns no body here —
 *   the list is re-read, like everywhere else after a write.
 * - Equipamentos belong to the client (never to a contract); the list
 *   answer carries each machine's usage alongside it.
 *
 * Serialization discipline (the Fase 1, increment 5 lesson): the fields
 * that define a payload — clientId, billingMode, contractType — have no
 * defaults, so they are always sent; a null [ContractUpdateDto.monthlyFeeCents]
 * or [RateInputDto.effectiveTo] is omitted on the wire
 * (`explicitNulls = false`), which is exactly what «not a fixed
 * contract» and «no Válida até» mean to the server.
 */
@Serializable
data class ContractInputDto(
    val clientId: String,
    val billingMode: String,
    val includedVisits: Int,
    val retainerFeeCents: Long,
    val contractType: String,
    val monthlyFeeCents: Long? = null,
    val paymentTermDays: Int,
)

@Serializable
data class ContractUpdateDto(
    val billingMode: String,
    val includedVisits: Int,
    val retainerFeeCents: Long,
    val contractType: String,
    val monthlyFeeCents: Long? = null,
    val paymentTermDays: Int,
)

@Serializable
data class RateDto(
    val id: String,
    val contractId: String,
    val effectiveFrom: String,
    val effectiveTo: String? = null,
    val normalStart: String,
    val normalEnd: String,
    val extraEnd: String,
    val normalRateCents: Long,
    val extraRateCents: Long,
    val specialRateCents: Long,
    val lunchMinutes: Int = 60,
    val dinnerMinutes: Int = 60,
)

@Serializable
data class RateInputDto(
    val effectiveFrom: String,
    val effectiveTo: String? = null,
    val normalStart: String,
    val normalEnd: String,
    val extraEnd: String,
    val normalRateCents: Long,
    val extraRateCents: Long,
    val specialRateCents: Long,
    val lunchMinutes: Int,
    val dinnerMinutes: Int,
)

/** The update body is the create body without the contract id (it rides in the path). */
@Serializable
data class RateUpdateDto(
    val effectiveFrom: String,
    val effectiveTo: String? = null,
    val normalStart: String,
    val normalEnd: String,
    val extraEnd: String,
    val normalRateCents: Long,
    val extraRateCents: Long,
    val specialRateCents: Long,
    val lunchMinutes: Int,
    val dinnerMinutes: Int,
)

@Serializable
data class EquipmentInputDto(
    val clientId: String,
    val name: String,
    val category: String,
)

/** Usage the server aggregates for one machine: visits, last visit, contracts seen. */
@Serializable
data class EquipmentUsageDto(
    val visits: Int = 0,
    val lastVisit: String? = null,
    val contractIds: List<String> = emptyList(),
)

/** One row of `GET /api/equipments`: the machine plus its usage. */
@Serializable
data class EquipmentListItemDto(
    val id: String,
    val clientId: String,
    val name: String,
    val category: String? = null,
    val usage: EquipmentUsageDto? = null,
)
