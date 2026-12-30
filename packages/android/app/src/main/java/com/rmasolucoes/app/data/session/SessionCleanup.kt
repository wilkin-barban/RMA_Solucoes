package com.rmasolucoes.app.data.session

import com.rmasolucoes.app.data.clients.ClientsCacheStore
import com.rmasolucoes.app.data.closings.ClosingsCacheStore
import com.rmasolucoes.app.data.dashboard.DashboardCacheStore
import com.rmasolucoes.app.data.entries.EntriesCacheStore
import com.rmasolucoes.app.data.entries.EntriesSessionCleaner
import com.rmasolucoes.app.data.history.HistoryCacheStore
import com.rmasolucoes.app.data.holidays.HolidaysCacheStore
import com.rmasolucoes.app.data.inbox.InboxCacheStore
import com.rmasolucoes.app.data.inbox.NotificationSeenStore
import com.rmasolucoes.app.data.inbox.PostedNotificationCanceller
import com.rmasolucoes.app.data.parts.PartsCacheStore
import com.rmasolucoes.app.data.parts.PhotoQueueSessionCleaner
import com.rmasolucoes.app.data.parts.PhotoQueueStore
import com.rmasolucoes.app.data.parts.QueuedPhotoFiles
import com.rmasolucoes.app.data.trash.TrashCacheStore
import dagger.Lazy
import javax.inject.Inject
import javax.inject.Singleton

/**
 * What has to leave the device when a session ends (audit M-A1). The
 * business read-caches are cleartext Preferences DataStore, so while a
 * session lives they hold the operator's working data at rest — client
 * names, month totals, closing snapshots, the notice centre, queued part
 * photos. The moment the session ends (sign-out, expiry, revocation, a
 * password or MFA change) none of that may stay behind for whoever picks
 * up the phone next or reads the app's storage.
 *
 * The encrypted session store is NOT part of this: it owns its own cycle
 * inside [SessionManager]. Device-level preferences are not business data
 * either and survive on purpose: the biometric-gate choice, the
 * notification-permission flag and the app-update state describe this
 * device, not the operator who just left.
 *
 * The stores are only half of what a session leaves behind: the screens
 * also write business files under `cacheDir` for the system viewers —
 * closing PDFs and downloaded visit attachments — and those are purged
 * through [BusinessCacheFiles] (residual R-Android-1 of the 1.2.7
 * re-verification: the DataStore purge alone left the last attachment
 * photo and the last closing PDF readable after sign-out).
 */
interface SessionCleanup {

    /** Empties every business cache and cancels the posted notifications. */
    suspend fun clearBusinessData()

    /** For tests and for call sites that do not own the caches. */
    object None : SessionCleanup {
        override suspend fun clearBusinessData() = Unit
    }
}

/**
 * The production [SessionCleanup]: one clear per store, each isolated — a
 * cache that fails to empty must not hold the others, or the sign-out
 * itself, hostage. The photo queue goes whole: its records and their
 * files, which are compressed photos of the operator's work. The posted
 * inbox notifications are cancelled too: their content belongs to the
 * session that just ended.
 */
@Singleton
class DefaultSessionCleanup @Inject constructor(
    private val dashboardCache: DashboardCacheStore,
    private val entriesCache: EntriesCacheStore,
    private val entriesSessionCleaner: Lazy<EntriesSessionCleaner>,
    private val closingsCache: ClosingsCacheStore,
    private val clientsCache: ClientsCacheStore,
    private val historyCache: HistoryCacheStore,
    private val trashCache: TrashCacheStore,
    private val holidaysCache: HolidaysCacheStore,
    private val partsCache: PartsCacheStore,
    private val photoQueue: PhotoQueueStore,
    private val photoQueueSessionCleaner: PhotoQueueSessionCleaner,
    private val queuedPhotoFiles: QueuedPhotoFiles,
    private val inboxCache: InboxCacheStore,
    private val notificationSeen: NotificationSeenStore,
    private val postedNotifications: PostedNotificationCanceller,
    private val cacheFiles: BusinessCacheFiles,
) : SessionCleanup {

    override suspend fun clearBusinessData() {
        runCatching { dashboardCache.clear() }
        runCatching { entriesCache.clear() }
        runCatching { entriesSessionCleaner.get().onSessionEnded() }
        runCatching { closingsCache.clear() }
        runCatching { clientsCache.clear() }
        runCatching { historyCache.clear() }
        runCatching { trashCache.clear() }
        runCatching { holidaysCache.clear() }
        runCatching { partsCache.clear() }
        runCatching { inboxCache.clear() }
        runCatching { notificationSeen.clear() }
        runCatching { photoQueueSessionCleaner.onSessionEnded() }
        runCatching {
            val queued = photoQueue.load()
            queued.forEach { photo -> runCatching { queuedPhotoFiles.delete(photo.id) } }
            photoQueue.save(emptyList())
        }
        runCatching { postedNotifications.cancelAll() }
        runCatching { cacheFiles.purge() }
    }
}
