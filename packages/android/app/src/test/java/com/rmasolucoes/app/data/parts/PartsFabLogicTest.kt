package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.PartDto
import com.rmasolucoes.app.core.network.PartPhotoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PartsFabLogicTest {

    private fun part(id: String, photos: List<PartPhotoDto> = emptyList()) = PartWithPhotos(
        part = PartDto(
            id = id,
            entryId = "e-1",
            clientId = "c-1",
            equipmentId = "eq-1",
            name = "Peça $id",
            costCents = 1000,
            notes = null,
            version = 1,
            createdAt = "2026-12-19T09:00:00Z",
            updatedAt = "2026-12-19T09:00:00Z",
        ),
        photos = photos,
    )

    private fun serverPhoto(id: String, kind: String) = PartPhotoDto(
        id = id,
        kind = kind,
        contentType = "image/jpeg",
        sizeBytes = 1024,
        createdAt = "2026-12-19T09:00:00Z",
    )

    private fun queued(id: String, partId: String, kind: String = "BEFORE") = QueuedPhoto(
        id = id, partId = partId, kind = kind, sha256 = "sha-$id", state = QueuedPhotoState.PENDING,
    )

    @Test
    fun `with no parts the photo actions have no target`() {
        assertEquals(
            PartsFabLogic.PhotoTargetResolution.NoParts,
            PartsFabLogic.resolvePhotoTarget(emptyList()),
        )
    }

    @Test
    fun `with one part the photo actions go straight to it`() {
        assertEquals(
            PartsFabLogic.PhotoTargetResolution.Direct("p-1"),
            PartsFabLogic.resolvePhotoTarget(listOf(part("p-1"))),
        )
    }

    @Test
    fun `with several parts the operator chooses, in screen order`() {
        assertEquals(
            PartsFabLogic.PhotoTargetResolution.ChoosePart(listOf("p-1", "p-2", "p-3")),
            PartsFabLogic.resolvePhotoTarget(listOf(part("p-1"), part("p-2"), part("p-3"))),
        )
    }

    @Test
    fun `a side is full at the server maximum counting server and queued photos together`() {
        val four = part("p-1", photos = (1..4).map { serverPhoto("b$it", "BEFORE") })
        assertTrue(PartsFabLogic.sideHasRoom(four, emptyList(), "BEFORE"))
        assertFalse(PartsFabLogic.sideHasRoom(four, listOf(queued("q-1", "p-1")), "BEFORE"))

        val five = part("p-1", photos = (1..5).map { serverPhoto("b$it", "BEFORE") })
        assertFalse(PartsFabLogic.sideHasRoom(five, emptyList(), "BEFORE"))
        assertTrue(PartsFabLogic.sideHasRoom(five, emptyList(), "AFTER"))
    }

    @Test
    fun `a photo action exists while any part has room on that side`() {
        val full = part("p-1", photos = (1..5).map { serverPhoto("b$it", "BEFORE") })
        val open = part("p-2")
        assertFalse(PartsFabLogic.anySideHasRoom(listOf(full), emptyList(), "BEFORE"))
        assertTrue(PartsFabLogic.anySideHasRoom(listOf(full, open), emptyList(), "BEFORE"))
        assertFalse(PartsFabLogic.anySideHasRoom(emptyList(), emptyList(), "BEFORE"))
    }
}
