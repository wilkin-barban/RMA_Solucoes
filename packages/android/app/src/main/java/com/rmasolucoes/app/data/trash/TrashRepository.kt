package com.rmasolucoes.app.data.trash

import com.rmasolucoes.app.data.cache.saveCacheBestEffort

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.AuditEventDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PurgeResultDto
import com.rmasolucoes.app.core.network.TrashApiException
import com.rmasolucoes.app.core.network.TrashDto
import com.rmasolucoes.app.core.network.TrashGateway
import com.rmasolucoes.app.data.session.SessionManager
import kotlinx.serialization.Serializable
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** The persisted trash read-cache (decision 2A), behind an interface for JVM tests. */
interface TrashCacheStore {
    suspend fun save(snapshot: TrashSnapshot, savedAtEpochMs: Long)
    suspend fun load(): Pair<TrashSnapshot, Long>?
    suspend fun clear()
}

/** What one trash read keeps for offline: the trash itself and the audit's first page. */
@Serializable
data class TrashSnapshot(
    val trash: TrashDto,
    val audit: List<AuditEventDto>,
)

/** A trash read: the server's lists, or the offline snapshot marked with its time. */
data class TrashLoad(
    val trash: TrashDto,
    val audit: List<AuditEventDto>,
    val auditHasMore: Boolean,
    /** False when the audit read failed alone: the web shows «Histórico indisponível» then. */
    val auditAvailable: Boolean = true,
    val cachedAtEpochMs: Long? = null,
)

/**
 * Lixeira (Fase 2, increment 4): the server's trash — trashed clients and
 * contracts with who sent them and when — plus the audit trail's first
 * page, behind the read cache of decision 2A.
 *
 * Offline rule, the same as the rest of the app: a network failure or a
 * server error serves the last good snapshot marked with its time; an
 * authentication failure is never masked by the cache. Writes are never
 * queued: without a connection they fail with the network message and
 * nothing is persisted locally. After every accepted write the snapshot
 * is re-read from the server, so what the operator sees (and a later
 * offline read) is the server's truth, never a local guess. A failed
 * audit read alone never hides the trash: it degrades to the web's
 * «Histórico indisponível», like the web panel does.
 */
@Singleton
class TrashRepository @Inject constructor(
    private val gateway: TrashGateway,
    private val sessionManager: SessionManager,
    private val cache: TrashCacheStore,
) {

    /** Clock, replaceable in tests. Not injected: Hilt cannot provide it. */
    internal var now: () -> Instant = { Instant.now() }

    suspend fun load(): TrashLoad {
        try {
            return fetch()
        } catch (error: NetworkException) {
            return cachedOrThrow(error)
        } catch (error: TrashApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(error)
            throw error
        } catch (error: ApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(error)
            throw error
        }
    }

    /** The next audit page (the web pages by 100); a live read, never cached. */
    suspend fun loadMoreAudit(offset: Int): List<AuditEventDto> =
        gateway.audit(sessionManager.validAccessToken(), TrashLogic.AUDIT_PAGE_SIZE, offset)

    suspend fun restoreClient(id: String) {
        gateway.restoreClient(sessionManager.validAccessToken(), id)
        refreshSnapshot()
    }

    suspend fun restoreContract(id: String) {
        gateway.restoreContract(sessionManager.validAccessToken(), id)
        refreshSnapshot()
    }

    /** The definitive purge of one section; the server backs up before deleting. */
    suspend fun purge(kind: String): PurgeResultDto {
        val result = gateway.purge(sessionManager.validAccessToken(), kind)
        refreshSnapshot()
        return result
    }

    private suspend fun fetch(): TrashLoad {
        val token = sessionManager.validAccessToken()
        val trash = gateway.trash(token)
        val audit = runCatching {
            gateway.audit(token, TrashLogic.AUDIT_PAGE_SIZE, 0)
        }
        val snapshot = TrashSnapshot(trash, audit.getOrDefault(emptyList()))
        saveCacheBestEffort("TrashCache") { cache.save(snapshot, now().toEpochMilli()) }
        return TrashLoad(
            trash = trash,
            audit = snapshot.audit,
            auditHasMore = TrashLogic.auditHasMore(snapshot.audit.size),
            auditAvailable = audit.isSuccess,
        )
    }

    private suspend fun refreshSnapshot() {
        runCatching { fetch() }
    }

    private suspend fun cachedOrThrow(original: Exception): TrashLoad {
        val snapshot = cache.load() ?: throw original
        return TrashLoad(
            trash = snapshot.first.trash,
            audit = snapshot.first.audit,
            auditHasMore = TrashLogic.auditHasMore(snapshot.first.audit.size),
            cachedAtEpochMs = snapshot.second,
        )
    }
}
