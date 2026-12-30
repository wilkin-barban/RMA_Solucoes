package com.rmasolucoes.app.data.dashboard

import com.rmasolucoes.app.data.cache.saveCacheBestEffort

import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.session.SessionManager
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** The persisted read-cache snapshot (decision 2A), behind an interface for JVM tests. */
interface DashboardCacheStore {
    suspend fun save(data: DashboardData, savedAtEpochMs: Long)
    suspend fun load(): Pair<DashboardData, Long>?
    suspend fun clear()
}

/**
 * Builds the Dashboard from the server's own pieces: the operator (`/auth/me`
 * through the session layer), the active contracts, their month summaries
 * (the server's totals — the app adds them up for display, it never computes
 * a visit), the operational radar and the inbox unread count.
 *
 * Offline rule (decision 2A): when the network fails, the last good snapshot
 * is served from the read cache and marked with its time; an authentication
 * failure is never masked by the cache — it ends the session, as it should.
 */
@Singleton
class DashboardRepository @Inject constructor(
    private val gateway: DashboardGateway,
    private val sessionManager: SessionManager,
    private val cache: DashboardCacheStore,
) {

    /** Clock, replaceable in tests. Not injected: Hilt cannot provide it. */
    internal var now: () -> Instant = { Instant.now() }

    suspend fun load(): DashboardLoad {
        try {
            val data = fetchFromServer()
            saveCacheBestEffort("DashboardCache") { cache.save(data, now().toEpochMilli()) }
            return DashboardLoad(data, cachedAtEpochMs = null)
        } catch (error: NetworkException) {
            return cachedOrThrow(error)
        } catch (error: ApiException) {
            // A server-side failure (5xx) may also fall back to the cache; an
            // auth or client error must surface as itself.
            if (error.httpStatus >= 500) return cachedOrThrow(error)
            throw error
        }
    }

    suspend fun clearCache() = cache.clear()

    private suspend fun cachedOrThrow(original: Exception): DashboardLoad {
        val snapshot = cache.load() ?: throw original
        return DashboardLoad(snapshot.first, cachedAtEpochMs = snapshot.second)
    }

    private suspend fun fetchFromServer(): DashboardData {
        val token = sessionManager.validAccessToken()
        val me = sessionManager.currentUser()
        val month = BrFormat.currentMonthKey(now())
        val contracts = gateway.contracts(token).filter { it.active }
        val clientsById = gateway.clients(token).associateBy({ it.id }, { it.name })
        val summaries = contracts.map { gateway.monthSummary(token, it.id, month) }
        val summaryByContract = summaries.associateBy { it.contractId }
        val radar = gateway.radar(token)
        val inbox = gateway.inbox(token, limit = 1)

        val perClient = contracts
            .groupBy { it.clientId }
            .map { (clientId, clientContracts) ->
                val first = clientContracts.first()
                val total = clientContracts.sumOf { summaryByContract[it.id]?.totals?.amountCents ?: 0L }
                ClientMonthTotal(
                    clientId = clientId,
                    clientName = clientsById[clientId] ?: "Cliente",
                    contractLabel = contractLabel(first),
                    detail = retainerDetail(first, summaryByContract[first.id]?.breakdown?.includedUsed, summaryByContract[first.id]?.breakdown?.includedVisits),
                    totalCents = total,
                )
            }
            .sortedBy { it.clientName.lowercase() }

        return DashboardData(
            monthKey = month,
            operatorName = me.name,
            totalCents = summaries.sumOf { it.totals.amountCents },
            visitsCount = summaries.sumOf { it.entries.size },
            activeClients = perClient.size,
            clients = perClient,
            radarItems = radar.items.map { item ->
                RadarPendency(
                    code = item.code,
                    clientId = item.clientId,
                    contractId = item.contractId,
                    month = item.month,
                    until = item.until,
                    clientName = item.clientId?.let { clientsById[it] },
                )
            },
            radarTotal = radar.total,
            unreadCount = inbox.unreadCount,
        )
    }

    private fun contractLabel(contract: ContractDto): String = when {
        contract.contractType == "FIXED_MONTHLY" -> "Mensal fixo"
        contract.billingMode == "RETAINER_WITH_INCLUDED_VISITS" -> "Abono"
        else -> "Contrato por hora"
    }

    private fun retainerDetail(contract: ContractDto, includedUsed: Int?, includedVisits: Int?): String? {
        if (contract.billingMode != "RETAINER_WITH_INCLUDED_VISITS") return null
        val used = includedUsed ?: return null
        val quota = includedVisits ?: contract.includedVisits
        return "$used de $quota visitas incluídas usadas"
    }
}
