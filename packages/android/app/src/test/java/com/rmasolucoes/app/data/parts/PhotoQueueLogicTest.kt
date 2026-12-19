package com.rmasolucoes.app.data.parts

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PhotoQueueLogicTest {

    private fun photo(
        id: String,
        partId: String = "p-1",
        kind: String = "BEFORE",
        sha: String = "sha-$id",
        state: QueuedPhotoState = QueuedPhotoState.PENDING,
    ) = QueuedPhoto(id = id, partId = partId, kind = kind, sha256 = sha, state = state)

    @Test
    fun `enqueue dedupes the same bytes for the same part and side`() {
        val first = PhotoQueueLogic.enqueue(emptyList(), photo("a", sha = "same"))
        val again = PhotoQueueLogic.enqueue(first, photo("b", sha = "same"))
        assertEquals(1, again.size)
        assertEquals("a", again.single().id)
        // The same bytes on the OTHER side are a different, valid photo.
        val otherSide = PhotoQueueLogic.enqueue(again, photo("c", kind = "AFTER", sha = "same"))
        assertEquals(2, otherSide.size)
    }

    @Test
    fun `the drain takes the oldest first and an interrupted upload is retried`() {
        val queue = listOf(
            photo("old", state = QueuedPhotoState.UPLOADING),
            photo("new"),
            photo("parked", state = QueuedPhotoState.ERROR),
        )
        assertEquals("old", PhotoQueueLogic.nextPending(queue)?.id)
        assertNull(PhotoQueueLogic.nextPending(listOf(photo("x", state = QueuedPhotoState.ERROR))))
    }

    @Test
    fun `transitions keep the record's bookkeeping`() {
        var queue = listOf(photo("a"))
        queue = PhotoQueueLogic.markUploading(queue, "a")
        assertEquals(QueuedPhotoState.UPLOADING, queue.single().state)
        assertEquals(1, queue.single().attempts)
        queue = PhotoQueueLogic.markRetryable(queue, "a")
        assertEquals(QueuedPhotoState.PENDING, queue.single().state)
        queue = PhotoQueueLogic.markError(queue, "a", "photo_limit_reached")
        assertEquals(QueuedPhotoState.ERROR, queue.single().state)
        assertEquals("photo_limit_reached", queue.single().lastErrorCode)
        queue = PhotoQueueLogic.requeue(queue, "a")
        assertEquals(QueuedPhotoState.PENDING, queue.single().state)
        assertNull(queue.single().lastErrorCode)
        queue = PhotoQueueLogic.markDone(queue, "a")
        assertTrue(queue.isEmpty())
    }

    @Test
    fun `refusal classification matches the server's rules`() {
        assertTrue(PhotoQueueLogic.isAlreadyThere("photo_duplicate"))
        assertFalse(PhotoQueueLogic.isAlreadyThere("closing_closed"))
        assertTrue(PhotoQueueLogic.isTerminalRefusal("photo_limit_reached"))
        assertTrue(PhotoQueueLogic.isTerminalRefusal("closing_closed"))
        assertTrue(PhotoQueueLogic.isTerminalRefusal("unsupported_media_type"))
        assertTrue(PhotoQueueLogic.isTerminalRefusal("file_too_large"))
        assertFalse(PhotoQueueLogic.isTerminalRefusal("invalid_request"))
        assertFalse(PhotoQueueLogic.isTerminalRefusal(null))
    }

    @Test
    fun `forPart and discard only touch their own records`() {
        val queue = listOf(photo("a", partId = "p-1"), photo("b", partId = "p-2"))
        assertEquals(listOf("a"), PhotoQueueLogic.forPart(queue, "p-1").map { it.id })
        assertEquals(listOf("b"), PhotoQueueLogic.discard(queue, "a").map { it.id })
    }
}
