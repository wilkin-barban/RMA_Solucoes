package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.PartErrorMessages

/**
 * Pure logic behind the Peças actions of the universal create button
 * (see CreateFab). The button's photo actions need ONE part to act on:
 * with a single part on screen that part is the target; with several, the
 * operator picks which one first — the button never guesses. A side that
 * already holds the server's maximum of photos offers no action, exactly
 * like the photo grid did. JVM-tested.
 */
object PartsFabLogic {

    /** Where a photo action of the create button lands. */
    sealed interface PhotoTargetResolution {
        /** No part on screen: photo actions are not offered at all. */
        data object NoParts : PhotoTargetResolution

        /** Exactly one part: it is the target, no choice needed. */
        data class Direct(val partId: String) : PhotoTargetResolution

        /** Several parts: the operator chooses one of these first. */
        data class ChoosePart(val partIds: List<String>) : PhotoTargetResolution
    }

    fun resolvePhotoTarget(items: List<PartWithPhotos>): PhotoTargetResolution = when (items.size) {
        0 -> PhotoTargetResolution.NoParts
        1 -> PhotoTargetResolution.Direct(items.single().part.id)
        else -> PhotoTargetResolution.ChoosePart(items.map { it.part.id })
    }

    /** Photos of one side of one part, the server's and the queued ones together. */
    fun sideCount(item: PartWithPhotos, queued: List<QueuedPhoto>, kind: String): Int =
        PhotoGalleryLogic.forSide(item, queued, kind).size

    /** A side can still take a photo while it is below the server's maximum. */
    fun sideHasRoom(item: PartWithPhotos, queued: List<QueuedPhoto>, kind: String): Boolean =
        sideCount(item, queued, kind) < PartErrorMessages.MAX_PHOTOS_PER_KIND

    /** A photo action for a side exists while at least one part has room on it. */
    fun anySideHasRoom(items: List<PartWithPhotos>, queued: List<QueuedPhoto>, kind: String): Boolean =
        items.any { sideHasRoom(it, queued, kind) }
}
