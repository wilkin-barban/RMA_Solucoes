package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models of Parâmetros — Feriados (Fase 2, increment 5), mirroring
 * the real backend contract in `packages/backend/src/routes/resources.js`:
 * `GET /api/holidays` answers every row ordered by date, and each row
 * carries the database-wide monotonic `version` the write endpoints echo
 * back — a stale version is refused with `409 holiday_version_conflict`
 * and nothing is written. The date is the row's identity: it can be
 * created and deleted, never edited (the web panel says why: the
 * already-posted history is preserved).
 */
@Serializable
data class HolidayDto(
    /** ISO date «yyyy-MM-dd», the row's identity. */
    val date: String,
    val name: String,
    /** national | state | municipal */
    val scope: String = "national",
    val enabled: Boolean = true,
    /** The revision the operator read; writes echo it back. */
    val version: Int = 0,
)

/** `POST /api/holidays`: an upsert — a date that already exists is updated. */
@Serializable
data class HolidayCreateDto(
    val date: String,
    val name: String,
    val scope: String,
)

/** `PUT /api/holidays/{date}`: name and scope only; the date never moves. */
@Serializable
data class HolidayUpdateDto(
    val name: String,
    val scope: String,
    val version: Int,
)

/** `PATCH /api/holidays/{date}`: the enabled toggle, version-guarded like the edit. */
@Serializable
data class HolidayEnabledDto(
    val enabled: Boolean,
    val version: Int,
)
