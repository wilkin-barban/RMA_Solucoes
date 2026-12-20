package com.rmasolucoes.app.core.network

import kotlinx.serialization.Serializable

/**
 * Wire models of the Lixeira (Fase 2, increment 4), mirroring the real
 * backend contract: `GET /api/trash` in
 * `packages/backend/src/routes/resources.js` and the purge in
 * `packages/backend/src/routes/trash.js`. The trash holds only clients
 * and contracts — equipment never goes to the trash on the server (its
 * delete is definitive there), so it has no place here either.
 */
@Serializable
data class TrashClientDto(
    val id: String,
    val name: String,
    /** When the client was sent to the Lixeira (ISO instant), when the server says. */
    val deletedAt: String? = null,
    /** Who sent it, when the server still knows the operator's name. */
    val deletedByName: String? = null,
)

@Serializable
data class TrashContractDto(
    val id: String,
    val clientId: String,
    val clientName: String,
    /** HOURLY_FROM_FIRST_VISIT | RETAINER_WITH_INCLUDED_VISITS */
    val billingMode: String,
    val includedVisits: Int = 0,
    val retainerFeeCents: Long = 0,
    val deletedAt: String? = null,
    val deletedByName: String? = null,
    /**
     * The contract's client is itself in the Lixeira: the server refuses
     * the restore with `client_trashed` until the client is restored
     * first, and the web panel disables the button with that reason.
     */
    val clientTrashed: Boolean = false,
)

@Serializable
data class TrashDto(
    val clients: List<TrashClientDto> = emptyList(),
    val contracts: List<TrashContractDto> = emptyList(),
)

/**
 * One row of `GET /api/audit`: the trash audit trail the web panel shows
 * under the Lixeira (and the parts events the server also records).
 */
@Serializable
data class AuditEventDto(
    val id: String,
    /** client | contract | part */
    val entity: String,
    /** Null on events that name no record (e.g. auth.* in the real payload). */
    val entityId: String? = null,
    /** client.trashed | client.restored | client.purged | contract.* | part.* */
    val action: String,
    /** The operator's name, when the account still exists. */
    val actor: String? = null,
    val createdAt: String? = null,
)

@Serializable
data class PurgeInputDto(
    /** clients | contracts | all */
    val kind: String,
)

@Serializable
data class PurgeRemovedDto(
    val clients: Int = 0,
    val contracts: Int = 0,
)

/**
 * The purge answer: how much was removed and the automatic backup the
 * server created before deleting anything (null when nothing was
 * removed). The backup is the operator's safety net; the app names the
 * fact, never the server path.
 */
@Serializable
data class PurgeResultDto(
    val removed: PurgeRemovedDto = PurgeRemovedDto(),
    val backup: String? = null,
)
