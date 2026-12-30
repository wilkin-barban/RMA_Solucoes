package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PartApiException
import com.rmasolucoes.app.core.network.PartsGateway
import com.rmasolucoes.app.data.session.SessionManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.security.MessageDigest
import java.util.UUID
import javax.inject.Inject
import dagger.Lazy
import javax.inject.Singleton

/** What one drain pass did, for tests and for the caller's own bookkeeping. */
data class DrainOutcome(
    val uploaded: Int = 0,
    val alreadyThere: Int = 0,
    val parkedInError: Int = 0,
    /** True when the pass stopped early (no connection, no session): items remain PENDING. */
    val stoppedEarly: Boolean = false,
)

/**
 * Owns the photo upload queue: enqueueing compressed photos, the visible
 * state of every waiting photo, and the drain that uploads them — called
 * when a photo is added, when the app opens, when the parts screen appears
 * and by the WorkManager job when connectivity returns.
 *
 * Uncertain uploads are safe by the server's own rule (see [PhotoQueue]):
 * the retry of a photo that did arrive is refused as `photo_duplicate`,
 * which completes the item instead of duplicating it.
 */
@Singleton
class PhotoUploadManager @Inject constructor(
    private val gateway: PartsGateway,
    private val sessionManager: Lazy<SessionManager>,
    private val store: PhotoQueueStore,
    private val files: QueuedPhotoFiles,
) : PhotoQueueSessionCleaner {

    private val _queue = MutableStateFlow<List<QueuedPhoto>>(emptyList())
    val queue: StateFlow<List<QueuedPhoto>> = _queue.asStateFlow()

    private val mutex = Mutex()
    private val drainMutex = Mutex()
    private var loaded = false
    private val activeDrains = mutableSetOf<Job>()
    @Volatile
    private var sessionEpoch = 0L

    internal var nowEpochMs: () -> Long = { System.currentTimeMillis() }

    override suspend fun onSessionEnded() {
        val drains = synchronized(activeDrains) {
            sessionEpoch += 1
            activeDrains.toList().also { activeDrains.clear() }
        }
        drains.forEach { it.cancel() }
        mutex.withLock {
            _queue.value = emptyList()
            loaded = false
        }
    }

    suspend fun ensureLoaded() {
        mutex.withLock {
            if (!loaded) {
                _queue.value = store.load()
                loaded = true
            }
        }
    }

    /**
     * Stores one compressed photo in the queue and returns its record. The
     * same bytes already waiting for the same part and side return the
     * existing record instead of a second file (local dedupe; the server
     * would refuse the copy anyway).
     */
    suspend fun enqueue(partId: String, kind: String, bytes: ByteArray): QueuedPhoto {
        ensureLoaded()
        val sha = sha256Hex(bytes)
        mutex.withLock {
            val existing = _queue.value.firstOrNull {
                it.partId == partId && it.kind == kind && it.sha256 == sha
            }
            if (existing != null) return existing
            val record = QueuedPhoto(
                id = UUID.randomUUID().toString(),
                partId = partId,
                kind = kind,
                sha256 = sha,
                createdAtEpochMs = nowEpochMs(),
            )
            files.write(record.id, bytes)
            persist(PhotoQueueLogic.enqueue(_queue.value, record))
            return record
        }
    }

    /** The operator's manual retry of one parked photo, then a drain. */
    suspend fun retry(id: String) {
        ensureLoaded()
        mutex.withLock { persist(PhotoQueueLogic.requeue(_queue.value, id)) }
    }

    /** The operator discards one waiting/parked photo: record and file go away. */
    suspend fun discard(id: String) {
        ensureLoaded()
        mutex.withLock {
            persist(PhotoQueueLogic.discard(_queue.value, id))
            files.delete(id)
        }
    }

    /** Discards every queued photo of a part that no longer exists (deleted on the server). */
    suspend fun discardPart(partId: String) {
        ensureLoaded()
        mutex.withLock {
            val doomed = PhotoQueueLogic.forPart(_queue.value, partId)
            var next = _queue.value
            doomed.forEach { next = PhotoQueueLogic.discard(next, it.id) }
            persist(next)
            doomed.forEach { files.delete(it.id) }
        }
    }

    /** Starts a drain in the given scope when one is not already running. */
    fun kick(scope: CoroutineScope) {
        scope.launch {
            runCatching { drain() }
        }
    }

    /**
     * Uploads the pending photos, oldest first, until the queue is empty or
     * the pass must stop (no connection, no session). One item's terminal
     * refusal never blocks the photos behind it.
     */
    suspend fun drain(): DrainOutcome {
        ensureLoaded()
        val epoch = sessionEpoch
        return drainMutex.withLock {
            if (epoch != sessionEpoch) return@withLock DrainOutcome(stoppedEarly = true)
            drainPass(epoch)
        }
    }

    private suspend fun drainPass(epoch: Long): DrainOutcome {
        val job = currentCoroutineContext()[Job]
        if (job != null) {
            val registered = synchronized(activeDrains) {
                if (epoch != sessionEpoch) {
                    false
                } else {
                    activeDrains += job
                    true
                }
            }
            if (!registered) return DrainOutcome(stoppedEarly = true)
        }
        try {
            var uploaded = 0
            var alreadyThere = 0
            var parked = 0
            while (true) {
                val next = mutex.withLock {
                    if (epoch != sessionEpoch) return@withLock null
                    val item = PhotoQueueLogic.nextPending(_queue.value) ?: return@withLock null
                    persist(PhotoQueueLogic.markUploading(_queue.value, item.id))
                    _queue.value.first { it.id == item.id }
                }
                if (next == null) {
                    if (epoch != sessionEpoch) return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                    break
                }
                val file = files.fileFor(next.id)
                if (!file.exists()) {
                    if (!persistCurrent(epoch) { PhotoQueueLogic.markError(it, next.id, LOCAL_FILE_MISSING) }) {
                        return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                    }
                    parked++
                    continue
                }
                val token = try {
                    sessionManager.get().validAccessToken()
                } catch (error: ApiException) {
                    if (!persistCurrent(epoch) { PhotoQueueLogic.markRetryable(it, next.id) }) {
                        return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                    }
                    return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                }
                if (epoch != sessionEpoch) return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                try {
                    gateway.uploadPhoto(token, next.partId, next.kind, file)
                    if (!persistCurrent(epoch) { PhotoQueueLogic.markDone(it, next.id) }) {
                        return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                    }
                    files.delete(next.id)
                    uploaded++
                } catch (error: PartApiException) {
                    when {
                        PhotoQueueLogic.isAlreadyThere(error.code) -> {
                            // The uncertain upload had in fact arrived: complete, never duplicate.
                            if (!persistCurrent(epoch) { PhotoQueueLogic.markDone(it, next.id) }) {
                                return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                            }
                            files.delete(next.id)
                            alreadyThere++
                        }
                        error.httpStatus == 401 -> {
                            // The session could not be refreshed for this
                            // upload (audit H-01): the photo is NOT refused by
                            // the server, it is waiting for a session. Park it
                            // as retryable and stop the pass; the worker's
                            // backoff (or the next sign-in) drains it later.
                            if (!persistCurrent(epoch) { PhotoQueueLogic.markRetryable(it, next.id) }) {
                                return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                            }
                            return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                        }
                        PhotoQueueLogic.isTerminalRefusal(error.code) || error.httpStatus in 400..499 -> {
                            if (!persistCurrent(epoch) { PhotoQueueLogic.markError(it, next.id, error.code) }) {
                                return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                            }
                            parked++
                        }
                        else -> {
                            if (!persistCurrent(epoch) { PhotoQueueLogic.markRetryable(it, next.id) }) {
                                return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                            }
                            return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                        }
                    }
                } catch (error: NetworkException) {
                    if (!persistCurrent(epoch) { PhotoQueueLogic.markRetryable(it, next.id) }) {
                        return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                    }
                    return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = true)
                }
            }
            return DrainOutcome(uploaded, alreadyThere, parked, stoppedEarly = false)
        } finally {
            if (job != null) synchronized(activeDrains) { activeDrains.remove(job) }
        }
    }

    private suspend fun persistCurrent(
        epoch: Long,
        transform: (List<QueuedPhoto>) -> List<QueuedPhoto>,
    ): Boolean = mutex.withLock {
        if (epoch != sessionEpoch) return@withLock false
        persist(transform(_queue.value))
        true
    }

    private suspend fun persist(next: List<QueuedPhoto>) {
        _queue.value = next
        store.save(next)
    }

    companion object {
        /** The queue file vanished from the device: only the operator can decide (re-take or discard). */
        const val LOCAL_FILE_MISSING: String = "arquivo_local_ausente"

        fun sha256Hex(bytes: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    }
}
