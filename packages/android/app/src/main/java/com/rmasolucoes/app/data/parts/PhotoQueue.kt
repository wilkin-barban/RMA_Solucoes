package com.rmasolucoes.app.data.parts

import kotlinx.serialization.Serializable

/**
 * The photo upload queue (plan §5/§6): the ONLY deferred write of the app.
 * A photo taken without a connection — or whose upload failed — waits here,
 * on this device, with its state visible to the operator, until it reaches
 * the server. The part and the visit always exist on the server first; a
 * queued photo never creates business data by itself.
 *
 * Idempotency: the server deduplicates photos by content hash inside one
 * side (BEFORE/AFTER) of one part. So an upload whose answer was lost is
 * safe to retry: if the photo did arrive, the retry is refused with
 * `photo_duplicate`, which the drain reads as "already there" and completes
 * the item. The limit of the strategy is the mirror of that rule: a
 * genuinely different photo with byte-identical content in the same side
 * would also read as duplicate — which is exactly the web's rule too, so
 * both apps agree on what counts as a repeated photo.
 */

enum class QueuedPhotoState { PENDING, UPLOADING, ERROR }

@Serializable
data class QueuedPhoto(
    /** Local id; also the file name inside the queue directory. */
    val id: String,
    val partId: String,
    /** BEFORE | AFTER */
    val kind: String,
    /** SHA-256 of the compressed file, for local dedupe and diagnosis. */
    val sha256: String,
    val state: QueuedPhotoState = QueuedPhotoState.PENDING,
    val attempts: Int = 0,
    /** The stable server code of the last refusal, when it ended in ERROR. */
    val lastErrorCode: String? = null,
    val createdAtEpochMs: Long = 0,
)

/** Pure queue transitions and refusal classification. JVM-tested. */
object PhotoQueueLogic {

    /**
     * Adds a photo to the queue, deduplicated locally first: the same bytes
     * already waiting for the same part and side are the same evidence, so
     * the existing record is returned instead of a second one.
     */
    fun enqueue(queue: List<QueuedPhoto>, candidate: QueuedPhoto): List<QueuedPhoto> {
        val repeated = queue.any {
            it.partId == candidate.partId && it.kind == candidate.kind && it.sha256 == candidate.sha256
        }
        return if (repeated) queue else queue + candidate
    }

    /** The next item to upload, oldest first; an interrupted UPLOADING is retried as PENDING. */
    fun nextPending(queue: List<QueuedPhoto>): QueuedPhoto? =
        queue.firstOrNull { it.state == QueuedPhotoState.PENDING || it.state == QueuedPhotoState.UPLOADING }

    fun markUploading(queue: List<QueuedPhoto>, id: String): List<QueuedPhoto> =
        queue.map { if (it.id == id) it.copy(state = QueuedPhotoState.UPLOADING, attempts = it.attempts + 1) else it }

    /** Upload confirmed (or confirmed as already there): the record leaves the queue. */
    fun markDone(queue: List<QueuedPhoto>, id: String): List<QueuedPhoto> =
        queue.filterNot { it.id == id }

    /** A retryable failure (network, server 5xx): back to PENDING for the next drain. */
    fun markRetryable(queue: List<QueuedPhoto>, id: String): List<QueuedPhoto> =
        queue.map { if (it.id == id) it.copy(state = QueuedPhotoState.PENDING) else it }

    /** A refusal only the operator can resolve (limit, closed month, not a photo): parked in ERROR. */
    fun markError(queue: List<QueuedPhoto>, id: String, code: String?): List<QueuedPhoto> =
        queue.map {
            if (it.id == id) it.copy(state = QueuedPhotoState.ERROR, lastErrorCode = code) else it
        }

    /** The operator's manual retry of a parked photo. */
    fun requeue(queue: List<QueuedPhoto>, id: String): List<QueuedPhoto> =
        queue.map {
            if (it.id == id) it.copy(state = QueuedPhotoState.PENDING, lastErrorCode = null) else it
        }

    fun discard(queue: List<QueuedPhoto>, id: String): List<QueuedPhoto> =
        queue.filterNot { it.id == id }

    fun forPart(queue: List<QueuedPhoto>, partId: String): List<QueuedPhoto> =
        queue.filter { it.partId == partId }

    /**
     * Whether a server refusal ends the item in ERROR (operator decision)
     * instead of an automatic retry: retrying these can never succeed as-is.
     */
    fun isTerminalRefusal(code: String?): Boolean = when (code) {
        "photo_limit_reached",
        "closing_closed", "unsupported_media_type", "file_too_large",
        "invalid_kind", "file_required", "not_found", "entry_required",
        -> true
        else -> false
    }

    /** `photo_duplicate` is not a failure for the queue: the photo is already on the server. */
    fun isAlreadyThere(code: String?): Boolean = code == "photo_duplicate"
}
