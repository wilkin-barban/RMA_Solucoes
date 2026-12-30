package com.rmasolucoes.app.data.session

import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.HistoryRowDto
import com.rmasolucoes.app.core.network.HolidayDto
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.data.clients.ClientsCacheStore
import com.rmasolucoes.app.data.closings.ClosingMonthData
import com.rmasolucoes.app.data.closings.ClosingsCacheStore
import com.rmasolucoes.app.data.dashboard.DashboardCacheStore
import com.rmasolucoes.app.data.dashboard.DashboardData
import com.rmasolucoes.app.data.entries.EntriesCacheStore
import com.rmasolucoes.app.data.entries.EntriesMonthData
import com.rmasolucoes.app.data.entries.EntriesSessionCleaner
import com.rmasolucoes.app.data.history.HistoryCacheStore
import com.rmasolucoes.app.data.holidays.HolidaysCacheStore
import com.rmasolucoes.app.data.inbox.CachedInbox
import com.rmasolucoes.app.data.inbox.InboxCacheStore
import com.rmasolucoes.app.data.inbox.NotificationSeenStore
import com.rmasolucoes.app.data.inbox.PostedNotificationCanceller
import com.rmasolucoes.app.data.parts.EntryPartsData
import com.rmasolucoes.app.data.parts.PartsCacheStore
import com.rmasolucoes.app.data.parts.PhotoQueueSessionCleaner
import com.rmasolucoes.app.data.parts.PhotoQueueStore
import com.rmasolucoes.app.data.parts.QueuedPhoto
import com.rmasolucoes.app.data.parts.QueuedPhotoFiles
import com.rmasolucoes.app.data.trash.TrashCacheStore
import com.rmasolucoes.app.data.trash.TrashSnapshot
import java.io.File
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Audit M-A1: when a session ends, every business cache on the device is
 * emptied — the read-caches, the photo queue with its files, the notice
 * centre's memory — and the posted notifications are cancelled. Each fake
 * below models one store: seeded with data, it must report empty after
 * the cleanup, and a store that fails must not stop the others.
 */
class SessionCleanupTest {

    /** A cache fake: [hasData] stands for whatever the store persisted. */
    private abstract class FakeCache {
        var hasData: Boolean = true
        var clearCalls: Int = 0
        var failOnClear: Boolean = false

        protected fun doClear() {
            clearCalls++
            if (failOnClear) throw IllegalStateException("store unavailable")
            hasData = false
        }
    }

    private class FakeDashboardCache : FakeCache(), DashboardCacheStore {
        override suspend fun save(data: DashboardData, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(): Pair<DashboardData, Long>? = null
        override suspend fun clear() = doClear()
    }

    private class FakeEntriesCache : FakeCache(), EntriesCacheStore {
        override suspend fun save(key: String, data: EntriesMonthData, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(key: String): Pair<EntriesMonthData, Long>? = null
        override suspend fun clear() = doClear()
    }

    private class FakeClosingsCache : FakeCache(), ClosingsCacheStore {
        override suspend fun save(key: String, data: ClosingMonthData, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(key: String): Pair<ClosingMonthData, Long>? = null
        override suspend fun clear() = doClear()
    }

    private class FakeClientsCache : FakeCache(), ClientsCacheStore {
        override suspend fun save(clients: List<ClientDto>, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(): Pair<List<ClientDto>, Long>? = null
        override suspend fun clear() = doClear()
    }

    private class FakeHistoryCache : FakeCache(), HistoryCacheStore {
        override suspend fun save(key: String, rows: List<HistoryRowDto>, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(key: String): Pair<List<HistoryRowDto>, Long>? = null
        override suspend fun clear() = doClear()
    }

    private class FakeTrashCache : FakeCache(), TrashCacheStore {
        override suspend fun save(snapshot: TrashSnapshot, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(): Pair<TrashSnapshot, Long>? = null
        override suspend fun clear() = doClear()
    }

    private class FakeHolidaysCache : FakeCache(), HolidaysCacheStore {
        override suspend fun save(holidays: List<HolidayDto>, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(): Pair<List<HolidayDto>, Long>? = null
        override suspend fun clear() = doClear()
    }

    private class FakePartsCache : FakeCache(), PartsCacheStore {
        override suspend fun save(entryId: String, data: EntryPartsData, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(entryId: String): Pair<EntryPartsData, Long>? = null
        override suspend fun clear() = doClear()
    }

    private class FakeInboxCache : FakeCache(), InboxCacheStore {
        override suspend fun save(items: List<InboxItemDto>, unreadCount: Int, savedAtEpochMs: Long) { hasData = true }
        override suspend fun load(): CachedInbox? = null
        override suspend fun clear() = doClear()
    }

    private class FakeNotificationSeen : FakeCache(), NotificationSeenStore {
        override suspend fun notifiedIds(): Set<String> = if (hasData) setOf("n1") else emptySet()
        override suspend fun saveNotifiedIds(ids: Set<String>) { hasData = ids.isNotEmpty() }
        override suspend fun clear() = doClear()
    }

    private class FakePhotoQueue : PhotoQueueStore {
        var queue: List<QueuedPhoto> = emptyList()
        override suspend fun load(): List<QueuedPhoto> = queue
        override suspend fun save(queue: List<QueuedPhoto>) { this.queue = queue }
    }

    private class FakePhotoQueueCleaner : PhotoQueueSessionCleaner {
        var sessionEndCalls = 0
        override suspend fun onSessionEnded() { sessionEndCalls++ }
    }

    private class FakeEntriesSessionCleaner : EntriesSessionCleaner {
        var sessionEndCalls = 0
        override suspend fun onSessionEnded() { sessionEndCalls++ }
    }

    private class FakePhotoFiles : QueuedPhotoFiles {
        val deletedIds = mutableListOf<String>()
        override fun fileFor(id: String): File = File("queue/$id.jpg")
        override fun write(id: String, bytes: ByteArray): File = fileFor(id)
        override fun delete(id: String) { deletedIds += id }
    }

    private class FakeCanceller : PostedNotificationCanceller {
        var cancelCalls = 0
        override fun cancelAll() { cancelCalls++ }
    }

    private class FakeCacheFiles : BusinessCacheFiles {
        var purgeCalls = 0
        var failOnPurge = false
        override fun purge() {
            purgeCalls++
            if (failOnPurge) throw IllegalStateException("cache unavailable")
        }
    }

    private class Fixture {
        val dashboard = FakeDashboardCache()
        val entries = FakeEntriesCache()
        val entriesCleaner = FakeEntriesSessionCleaner()
        val closings = FakeClosingsCache()
        val clients = FakeClientsCache()
        val history = FakeHistoryCache()
        val trash = FakeTrashCache()
        val holidays = FakeHolidaysCache()
        val parts = FakePartsCache()
        val inbox = FakeInboxCache()
        val seen = FakeNotificationSeen()
        val photoQueue = FakePhotoQueue()
        val photoQueueCleaner = FakePhotoQueueCleaner()
        val photoFiles = FakePhotoFiles()
        val canceller = FakeCanceller()
        val cacheFiles = FakeCacheFiles()

        val caches: List<FakeCache> =
            listOf(dashboard, entries, closings, clients, history, trash, holidays, parts, inbox, seen)

        fun cleanup(): DefaultSessionCleanup = DefaultSessionCleanup(
            dashboardCache = dashboard,
            entriesCache = entries,
            entriesSessionCleaner = object : dagger.Lazy<EntriesSessionCleaner> { override fun get(): EntriesSessionCleaner = entriesCleaner },
            closingsCache = closings,
            clientsCache = clients,
            historyCache = history,
            trashCache = trash,
            holidaysCache = holidays,
            partsCache = parts,
            photoQueue = photoQueue,
            photoQueueSessionCleaner = photoQueueCleaner,
            queuedPhotoFiles = photoFiles,
            inboxCache = inbox,
            notificationSeen = seen,
            postedNotifications = canceller,
            cacheFiles = cacheFiles,
        )
    }

    @Test
    fun `every business store is empty after the cleanup`() = runTest {
        val f = Fixture()
        f.photoQueue.queue = listOf(
            QueuedPhoto(id = "p1", partId = "e1", kind = "BEFORE", sha256 = "aa"),
            QueuedPhoto(id = "p2", partId = "e1", kind = "AFTER", sha256 = "bb"),
        )

        f.cleanup().clearBusinessData()

        f.caches.forEach { cache ->
            assertEquals(1, cache.clearCalls)
            assertFalse(cache.hasData)
        }
        assertTrue(f.photoQueue.queue.isEmpty())
        assertEquals(1, f.entriesCleaner.sessionEndCalls)
        assertEquals(1, f.photoQueueCleaner.sessionEndCalls)
        assertEquals(listOf("p1", "p2"), f.photoFiles.deletedIds)
        assertEquals(1, f.canceller.cancelCalls)
        assertEquals(1, f.cacheFiles.purgeCalls)
    }

    @Test
    fun `one failing store does not keep the others`() = runTest {
        val f = Fixture()
        f.clients.failOnClear = true
        f.photoQueue.queue = listOf(QueuedPhoto(id = "p1", partId = "e1", kind = "BEFORE", sha256 = "aa"))

        f.cleanup().clearBusinessData()

        assertEquals(1, f.clients.clearCalls)
        assertTrue(f.clients.hasData) // its own failure stands, honestly
        f.caches.filter { it !== f.clients }.forEach { assertFalse(it.hasData) }
        assertTrue(f.photoQueue.queue.isEmpty())
        assertEquals(1, f.canceller.cancelCalls)
        assertEquals(1, f.cacheFiles.purgeCalls)
    }

    @Test
    fun `a failing cache purge does not keep the stores`() = runTest {
        val f = Fixture()
        f.cacheFiles.failOnPurge = true

        f.cleanup().clearBusinessData()

        f.caches.forEach { cache -> assertFalse(cache.hasData) }
        assertEquals(1, f.canceller.cancelCalls)
        assertEquals(1, f.cacheFiles.purgeCalls)
    }
}
