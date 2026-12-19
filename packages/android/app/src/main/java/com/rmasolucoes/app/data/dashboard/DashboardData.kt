package com.rmasolucoes.app.data.dashboard

import kotlinx.serialization.Serializable

/**
 * The Dashboard's aggregated month view. Every number in it was computed by
 * the server (per-contract month summaries); this layer only adds what the
 * server returned. It is serializable because it doubles as the read-cache
 * snapshot of decision 2A: the last good data, shown offline and marked as
 * such, never edited locally.
 */
@Serializable
data class DashboardData(
    val monthKey: String,
    val operatorName: String,
    val totalCents: Long,
    val visitsCount: Int,
    val activeClients: Int,
    val clients: List<ClientMonthTotal>,
    val radarItems: List<RadarPendency>,
    val radarTotal: Int,
    val unreadCount: Int,
)

@Serializable
data class ClientMonthTotal(
    val clientId: String,
    val clientName: String,
    val contractLabel: String,
    /** Retainer quota reading ("3 de 4 visitas incluídas usadas"); else null. */
    val detail: String?,
    val totalCents: Long,
)

@Serializable
data class RadarPendency(
    val code: String,
    val clientId: String?,
    val contractId: String?,
    val month: String?,
    val until: String?,
    val clientName: String?,
)

/** A dashboard load: fresh from the server, or the cached snapshot. */
data class DashboardLoad(
    val data: DashboardData,
    /** Epoch millis of the snapshot when [fromCache]; null when fresh. */
    val cachedAtEpochMs: Long?,
) {
    val fromCache: Boolean get() = cachedAtEpochMs != null
}
