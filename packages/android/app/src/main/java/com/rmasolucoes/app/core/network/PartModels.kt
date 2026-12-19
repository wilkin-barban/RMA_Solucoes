package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models for Peças (Fase 1, increment 4), mirroring the real backend
 * answers verified against `packages/backend/src/routes/parts.js`:
 *
 * - `GET /api/parts?entryId=` lists the parts of one visit; a part carries
 *   its photo COUNT (`photos`), never the photos themselves.
 * - A part is created with `POST /api/parts` and edited with
 *   `PUT /api/parts/:id`, which accepts the `version` the operator read and
 *   answers 409 `part_version_conflict` when someone else saved first.
 * - Photos live per part and per side: `GET/POST /api/parts/:id/photos`
 *   with `kind` BEFORE | AFTER, at most 5 per side, JPEG/PNG up to 10 MB.
 *   The server deduplicates by content hash inside one side: the same
 *   image twice in one column is a 409 `photo_duplicate`, which the upload
 *   queue reads as "already there" (see PhotoUploadManager).
 *
 * Money is the server's integer cents; the app never computes a part total.
 */

@Serializable
data class PartDto(
    val id: String,
    val entryId: String,
    val clientId: String,
    val equipmentId: String,
    val name: String,
    val costCents: Long,
    val notes: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    /** Optimistic-concurrency version, echoed back on update. */
    val version: Int = 0,
    /** How many photos the part has on the server (both sides together). */
    val photos: Int = 0,
)

/** The strict create input the backend accepts (zod `partInput`). */
@Serializable
data class PartInputDto(
    val entryId: String,
    val equipmentId: String,
    val name: String,
    val costCents: Long,
    val notes: String? = null,
)

/** The strict update input (zod `partUpdate`): `version` pins the edit to the read row. */
@Serializable
data class PartUpdateDto(
    val equipmentId: String,
    val name: String,
    val costCents: Long,
    val notes: String? = null,
    val version: Int? = null,
)

/** One stored photo of a part, as `GET /api/parts/:id/photos` lists it. */
@Serializable
data class PartPhotoDto(
    val id: String,
    /** BEFORE | AFTER */
    val kind: String,
    val contentType: String,
    val sizeBytes: Long,
    val createdAt: String? = null,
)

/** The backend error body for parts/photos: stable code plus its own pt-BR `message`. */
@Serializable
data class PartErrorBody(
    val error: String? = null,
    val message: String? = null,
    val kind: String? = null,
    val limit: Int? = null,
)
