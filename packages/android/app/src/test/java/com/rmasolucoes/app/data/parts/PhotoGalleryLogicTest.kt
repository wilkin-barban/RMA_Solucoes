package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.PartPhotoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PhotoGalleryLogicTest {

    private fun serverPhoto(id: String, kind: String) = PartPhotoDto(
        id = id,
        kind = kind,
        contentType = "image/jpeg",
        sizeBytes = 1024,
        createdAt = "2026-12-19T09:00:00Z",
    )

    private fun queued(
        id: String,
        kind: String = "BEFORE",
        state: QueuedPhotoState = QueuedPhotoState.PENDING,
        partId: String = "p-1",
    ) = QueuedPhoto(id = id, partId = partId, kind = kind, sha256 = "sha-$id", state = state)

    private val item = PartWithPhotos(
        part = com.rmasolucoes.app.core.network.PartDto(
            id = "p-1",
            entryId = "e-1",
            clientId = "c-1",
            equipmentId = "eq-1",
            name = "Sensor",
            costCents = 9990,
            notes = null,
            version = 1,
            createdAt = "2026-12-19T09:00:00Z",
            updatedAt = "2026-12-19T09:00:00Z",
        ),
        photos = listOf(
            serverPhoto("b1", "BEFORE"),
            serverPhoto("a1", "AFTER"),
            serverPhoto("b2", "BEFORE"),
        ),
    )

    @Test
    fun `the gallery orders Antes before Depois and the server before the queue inside a side`() {
        val queue = listOf(queued("q-after", kind = "AFTER"), queued("q-before"))
        val gallery = PhotoGalleryLogic.gallery(item, queue)
        assertEquals(listOf("b1", "b2", "q-before", "a1", "q-after"), gallery.map { it.key })
        assertEquals(listOf("BEFORE", "BEFORE", "BEFORE", "AFTER", "AFTER"), gallery.map { it.kind })
    }

    @Test
    fun `queued photos are marked pending with their state label and server photos are not`() {
        val queue = listOf(
            queued("q-pending"),
            queued("q-error", state = QueuedPhotoState.ERROR),
            queued("q-sending", state = QueuedPhotoState.UPLOADING),
        )
        val gallery = PhotoGalleryLogic.gallery(item, queue)
        val byKey = gallery.associateBy { it.key }
        assertFalse(byKey.getValue("b1").isPending)
        assertNull(byKey.getValue("b1").pendingLabel)
        assertTrue(byKey.getValue("q-pending").isPending)
        assertEquals("Aguardando envio", byKey.getValue("q-pending").pendingLabel)
        assertEquals("Erro no envio", byKey.getValue("q-error").pendingLabel)
        assertEquals("Enviando…", byKey.getValue("q-sending").pendingLabel)
    }

    @Test
    fun `the queue of another part never enters the gallery`() {
        val gallery = PhotoGalleryLogic.gallery(item, listOf(queued("q-other", partId = "p-2")))
        assertEquals(3, gallery.size)
        assertTrue(gallery.none { it.key == "q-other" })
    }

    @Test
    fun `side offsets and position labels agree with the gallery order`() {
        val queue = listOf(queued("q-before"))
        assertEquals(0, PhotoGalleryLogic.sideOffset(item, queue, "BEFORE"))
        assertEquals(3, PhotoGalleryLogic.sideOffset(item, queue, "AFTER"))
        assertEquals("2 de 7", PhotoGalleryLogic.positionLabel(1, 7))
        assertEquals("Antes", PhotoGalleryLogic.sideLabel("BEFORE"))
        assertEquals("Depois", PhotoGalleryLogic.sideLabel("AFTER"))
    }
}
