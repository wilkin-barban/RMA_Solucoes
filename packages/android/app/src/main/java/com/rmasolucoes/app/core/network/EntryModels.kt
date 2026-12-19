package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for Lançamentos (Fase 1, increment 3), mirroring the real
 * backend answers verified against `packages/backend/src/routes/entries.js`:
 * `GET /api/entries` returns full entries WITHOUT amounts (each row's amount
 * comes from `GET /api/entries/:id/calculation`, exactly like the web panel),
 * while the save answers (POST/PUT) carry the `amountCents` the server
 * calculated inside the write transaction (PR #55), so the saved row can be
 * seeded with its final value at once. Money is always the server's integer
 * cents; the app never computes a visit.
 */

@Serializable
data class EntryMaterialDto(
    val id: String? = null,
    val description: String,
    val quantity: Double,
    val unitPriceCents: Long? = null,
)

@Serializable
data class EntryAttachmentDto(
    val id: String,
    val filename: String,
    val contentType: String,
)

@Serializable
data class EntryDto(
    val id: String,
    val clientUuid: String,
    val contractId: String,
    /** ISO date "yyyy-MM-dd". */
    val date: String,
    /** BILLED | UNBILLED_SERVICE | ABSENCE */
    val attendance: String,
    val start: String? = null,
    val end: String? = null,
    val lunch: Boolean = false,
    val dinner: Boolean = false,
    /** Explicit meal minutes; null means "the vigência's default applies". */
    val lunchMinutes: Int? = null,
    val dinnerMinutes: Int? = null,
    val holiday: Boolean = false,
    /** INCLUDED | EXTRA — only on FIXED_MONTHLY contracts. */
    val chargeTreatment: String? = null,
    val note: String? = null,
    val createdAt: String? = null,
    val equipmentIds: List<String> = emptyList(),
    val materials: List<EntryMaterialDto> = emptyList(),
    val attachments: List<EntryAttachmentDto> = emptyList(),
)

/** The POST/PUT save answer: the entry plus the amount calculated in the write. */
@Serializable
data class EntrySaveResultDto(
    val id: String,
    val clientUuid: String,
    val contractId: String,
    val date: String,
    val attendance: String,
    val start: String? = null,
    val end: String? = null,
    val lunch: Boolean = false,
    val dinner: Boolean = false,
    val lunchMinutes: Int? = null,
    val dinnerMinutes: Int? = null,
    val holiday: Boolean = false,
    val chargeTreatment: String? = null,
    val note: String? = null,
    val createdAt: String? = null,
    val equipmentIds: List<String> = emptyList(),
    val materials: List<EntryMaterialDto> = emptyList(),
    val attachments: List<EntryAttachmentDto> = emptyList(),
    /** The server's amount for this visit; may be absent on an idempotent replay of a legacy row. */
    val amountCents: Long? = null,
    val idempotent: Boolean? = null,
)

@Serializable
data class ScheduleDto(
    val normalStart: String? = null,
    val normalEnd: String? = null,
    val extraEnd: String? = null,
    val normalRateCents: Long? = null,
    val extraRateCents: Long? = null,
    val specialRateCents: Long? = null,
    val lunchMinutes: Int? = null,
    val dinnerMinutes: Int? = null,
)

/** `GET /api/entries/:id/calculation` and `POST /api/entries/preview` share this shape. */
@Serializable
data class EntryCalculationDto(
    val normalMinutes: Int = 0,
    val extraMinutes: Int = 0,
    val specialMinutes: Int = 0,
    val totalMinutes: Int = 0,
    val amountCents: Long = 0,
    val included: Boolean = false,
    val holiday: Boolean = false,
    val workedMinutes: Int = 0,
    val schedule: ScheduleDto? = null,
)

/** The strict entry input the backend accepts (zod `entryInput`). */
@Serializable
data class EntryInputDto(
    val clientUuid: String,
    val contractId: String,
    val date: String,
    val attendance: String,
    val start: String? = null,
    val end: String? = null,
    val lunch: Boolean = false,
    val dinner: Boolean = false,
    val lunchMinutes: Int? = null,
    val dinnerMinutes: Int? = null,
    val holiday: Boolean = false,
    val chargeTreatment: String? = null,
    val note: String? = null,
    val equipmentIds: List<String> = emptyList(),
    val materials: List<EntryMaterialDto> = emptyList(),
)

@Serializable
data class EquipmentDto(
    val id: String,
    val clientId: String,
    val name: String,
    val category: String? = null,
)

/** The backend error body: stable `error` code plus the server's own pt-BR texts. */
@Serializable
data class EntryErrorBody(
    val error: String? = null,
    val message: String? = null,
    val detail: String? = null,
    val parts: Int? = null,
)
