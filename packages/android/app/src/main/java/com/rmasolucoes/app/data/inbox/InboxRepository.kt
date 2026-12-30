package com.rmasolucoes.app.data.inbox

import com.rmasolucoes.app.data.cache.saveCacheBestEffort

import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.session.SessionManager
import javax.inject.Inject
import javax.inject.Singleton

/** The persisted first-page snapshot of the mailbox (decision 2A). */
interface InboxCacheStore {
    suspend fun save(items: List<InboxItemDto>, unreadCount: Int, savedAtEpochMs: Long)
    suspend fun load(): CachedInbox?
    suspend fun clear()
}

data class CachedInbox(
    val items: List<InboxItemDto>,
    val unreadCount: Int,
    val savedAtEpochMs: Long,
)

/** A page of the centre; [cachedAtEpochMs] is set when it is the offline snapshot. */
data class InboxLoad(
    val items: List<InboxItemDto>,
    val unreadCount: Int,
    val cachedAtEpochMs: Long?,
)

/**
 * The notice centre's data (Fase 1, increment 6): the Fase 0.3 mailbox with
 * cursor pagination (`beforeId` walks to older notices), read state always
 * written on the server (never local-only), and the read cache of decision
 * 2A for the first page — offline, the centre shows the last good page,
 * marked with its hour, and marking read simply waits for the network.
 */
@Singleton
class InboxRepository @Inject constructor(
    private val gateway: DashboardGateway,
    private val sessionManager: SessionManager,
    private val cache: InboxCacheStore,
) {

    internal var nowEpochMs: () -> Long = { System.currentTimeMillis() }

    suspend fun firstPage(): InboxLoad {
        return try {
            val page = gateway.inbox(sessionManager.validAccessToken(), limit = PAGE_SIZE)
            saveCacheBestEffort("InboxCache") { cache.save(page.items, page.unreadCount, nowEpochMs()) }
            InboxLoad(page.items, page.unreadCount, cachedAtEpochMs = null)
        } catch (error: NetworkException) {
            val cached = cache.load()
                ?: throw error
            InboxLoad(cached.items, cached.unreadCount, cachedAtEpochMs = cached.savedAtEpochMs)
        }
    }

    /** The next older page; an empty answer means the mailbox is exhausted. */
    suspend fun nextPage(beforeId: String): InboxPageDto =
        gateway.inbox(sessionManager.validAccessToken(), limit = PAGE_SIZE, beforeId = beforeId)

    suspend fun markRead(item: InboxItemDto): InboxItemDto =
        gateway.markInboxRead(sessionManager.validAccessToken(), item.id)

    suspend fun markAllRead() {
        gateway.markAllInboxRead(sessionManager.validAccessToken())
    }

    companion object {
        const val PAGE_SIZE = 50
    }
}

/** Merges a freshly fetched older page into the visible list, without repeats. */
object InboxPaging {

    fun merge(current: List<InboxItemDto>, next: List<InboxItemDto>): List<InboxItemDto> {
        if (next.isEmpty()) return current
        val known = current.map { it.id }.toSet()
        return current + next.filter { it.id !in known }
    }
}
