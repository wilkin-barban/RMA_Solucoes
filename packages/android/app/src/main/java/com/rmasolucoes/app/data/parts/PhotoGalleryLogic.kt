package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.PartPhotoDto

/** Where a photo shown in Peças lives: already on the server, or still in the upload queue. */
enum class GalleryPhotoSource { SERVER, QUEUED }

/**
 * One photo of a part as the Peças view and the full-screen gallery present
 * it: the server's photo, or a queued local one that has NOT reached the
 * server yet. The two sources never merge silently — a queued photo always
 * carries its pending label so it can never be mistaken for a saved one.
 */
data class GalleryPhoto(
    /** Stable key: the server photo id, or the queue record id. */
    val key: String,
    val partId: String,
    /** BEFORE | AFTER */
    val kind: String,
    val source: GalleryPhotoSource,
    val serverPhoto: PartPhotoDto? = null,
    val queued: QueuedPhoto? = null,
) {
    val isPending: Boolean get() = source == GalleryPhotoSource.QUEUED

    /** The visible "not sent yet" label of a queued photo; null for a server photo. */
    val pendingLabel: String? get() = queued?.let { PhotoGalleryLogic.pendingLabel(it.state) }
}

/** Pure presentation logic of the Peças photo view and gallery. JVM-tested. */
object PhotoGalleryLogic {

    /** The sides in display order: Antes first, then Depois. */
    val SIDES: List<String> = listOf("BEFORE", "AFTER")

    fun sideLabel(kind: String): String = if (kind == "BEFORE") "Antes" else "Depois"

    /** The "not sent yet" label of a queue state, in the queue's own words. */
    fun pendingLabel(state: QueuedPhotoState): String = when (state) {
        QueuedPhotoState.PENDING -> "Aguardando envio"
        QueuedPhotoState.UPLOADING -> "Enviando…"
        QueuedPhotoState.ERROR -> "Erro no envio"
    }

    /** One side of one part: the server's photos first, then the queued ones, each in its own order. */
    fun forSide(item: PartWithPhotos, queued: List<QueuedPhoto>, kind: String): List<GalleryPhoto> =
        item.photosOfKind(kind).map { photo ->
            GalleryPhoto(key = photo.id, partId = item.part.id, kind = kind, source = GalleryPhotoSource.SERVER, serverPhoto = photo)
        } + queued.filter { it.partId == item.part.id && it.kind == kind }.map { record ->
            GalleryPhoto(key = record.id, partId = item.part.id, kind = kind, source = GalleryPhotoSource.QUEUED, queued = record)
        }

    /**
     * The whole gallery of a part: every saved photo and every queued one,
     * Antes before Depois, server before queued inside each side. The index
     * of a photo in this list is its gallery position, so the side grids and
     * the pager always agree on the order.
     */
    fun gallery(item: PartWithPhotos, queued: List<QueuedPhoto>): List<GalleryPhoto> =
        SIDES.flatMap { kind -> forSide(item, queued, kind) }

    /** The gallery index where a side starts (Antes at 0; Depois after every Antes photo). */
    fun sideOffset(item: PartWithPhotos, queued: List<QueuedPhoto>, kind: String): Int =
        SIDES.takeWhile { it != kind }.sumOf { forSide(item, queued, it).size }

    /** "2 de 7" — the pager's position label. */
    fun positionLabel(index: Int, total: Int): String = "${index + 1} de $total"
}
