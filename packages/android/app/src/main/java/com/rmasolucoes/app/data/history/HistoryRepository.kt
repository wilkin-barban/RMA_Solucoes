package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.data.cache.saveCacheBestEffort

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.HistoryGateway
import com.rmasolucoes.app.core.network.HistoryRowDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.entries.ClientContext
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.session.SessionManager
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** The persisted history read-cache (decision 2A), behind an interface for JVM tests. */
interface HistoryCacheStore {
    suspend fun save(key: String, rows: List<HistoryRowDto>, savedAtEpochMs: Long)
    suspend fun load(key: String): Pair<List<HistoryRowDto>, Long>?
    suspend fun clear()
}

/** A history read: the server's rows in the web's order, or the offline snapshot marked with its time. */
data class HistoryLoad(
    val rows: List<HistoryRowDto>,
    val cachedAtEpochMs: Long? = null,
)

/**
 * Histórico (Fase 2, increment 3): the archive of non-DRAFT closings
 * behind the web panel's own server-side filters, ordered by competence
 * descending like the web (D4, Santa Clara review 29/12/2026). The endpoint is unpaginated, so there is no paging
 * state to keep: each filter set is one read.
 *
 * Offline rule (decision 2A), the same as the rest of the app: a network
 * failure or a server error serves the last good snapshot **of that same
 * filter set**, marked with its time; a snapshot of other filters is
 * never dressed up as this answer, and an authentication failure is
 * never masked by the cache. The screen is a read — nothing is written
 * from here; paying, reopening and the PDF live in Fechamento, reached
 * through «Abrir mês».
 */
@Singleton
class HistoryRepository @Inject constructor(
    private val gateway: HistoryGateway,
    private val entriesRepository: EntriesRepository,
    private val contractsRepository: ContractsRepository,
    private val sessionManager: SessionManager,
    private val cache: HistoryCacheStore,
) {

    /** Clock, replaceable in tests. Not injected: Hilt cannot provide it. */
    internal var now: () -> Instant = { Instant.now() }

    /** The client/contract context the contract filter offers, shared with Lançamentos. */
    suspend fun contexts(): List<ClientContext> = entriesRepository.contexts()

    /** The vigências of the given contracts, so the filter and the cards can name each
     *  contract with the one label (Santa Clara review, 29/12/2026). */
    suspend fun ratesByContract(contractIds: List<String>): Map<String, List<RateDto>> =
        contractsRepository.ratesByContract(contractIds)

    suspend fun load(filters: HistoryFilters): HistoryLoad {
        val key = HistoryLogic.cacheKey(filters)
        try {
            val rows = gateway.history(
                sessionManager.validAccessToken(),
                HistoryLogic.queryMap(filters),
            )
            val ordered = HistoryLogic.sortByCompetenceDesc(rows)
            saveCacheBestEffort("HistoryCache") { cache.save(key, ordered, now().toEpochMilli()) }
            return HistoryLoad(ordered)
        } catch (error: NetworkException) {
            return cachedOrThrow(key, error)
        } catch (error: ApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(key, error)
            throw error
        }
    }

    private suspend fun cachedOrThrow(key: String, original: Exception): HistoryLoad {
        val snapshot = cache.load(key) ?: throw original
        return HistoryLoad(snapshot.first, cachedAtEpochMs = snapshot.second)
    }
}
