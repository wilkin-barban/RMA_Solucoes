package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.PartDto
import com.rmasolucoes.app.core.network.PartInputDto
import com.rmasolucoes.app.core.network.PartPhotoDto
import com.rmasolucoes.app.core.network.PartUpdateDto
import kotlinx.serialization.Serializable

/**
 * The Peças view of one visit: the server's parts, each with its photos
 * listed per side. Serializable because it doubles as the read-cache
 * snapshot of decision 2A, keyed by entry — the server's own answer stored
 * verbatim with its fetch time. Amounts are the server's integer cents;
 * nothing here computes money.
 */
@Serializable
data class PartWithPhotos(
    val part: PartDto,
    val photos: List<PartPhotoDto> = emptyList(),
) {
    fun photosOfKind(kind: String): List<PartPhotoDto> = photos.filter { it.kind == kind }
}

@Serializable
data class EntryPartsData(
    val entryId: String,
    val items: List<PartWithPhotos> = emptyList(),
)

/** A parts load: fresh from the server, or the cached snapshot. */
data class EntryPartsLoad(
    val data: EntryPartsData,
    val cachedAtEpochMs: Long?,
) {
    val fromCache: Boolean get() = cachedAtEpochMs != null
}

/** The part form's editable state; the cost stays in the operator's pt-BR text until sent. */
data class PartDraft(
    /** The part being edited; null while the form creates a new one. */
    val editingId: String? = null,
    /** The version the operator read, pinned on update (the server answers 409 on a race). */
    val editingVersion: Int = 0,
    val name: String = "",
    val equipmentId: String? = null,
    /** Cost as typed, pt-BR ("99,90"); converted by [PartFormLogic]. */
    val costText: String = "",
    val notes: String = "",
)

/** Pure form logic for Peças: pt-BR money text and the payload. JVM-tested. */
object PartFormLogic {

    /**
     * Parses the operator's money text into integer cents, or null when it
     * is not a readable amount: "99,90" -> 9990, "99,9" -> 9990,
     * "1.234,56" -> 123456, "100" -> 10000, "0" -> 0. Thousands dots are
     * only accepted in proper groups, so a stray dot never changes the value
     * tenfold by accident.
     */
    fun parseCostToCents(text: String): Long? {
        val raw = text.trim().removePrefix("R$").trim()
        if (raw.isEmpty()) return null
        val normalized = when {
            raw.contains(",") -> {
                val parts = raw.split(",")
                if (parts.size != 2) return null
                val intPart = parts[0].replace(".", "")
                val cents = parts[1]
                if (intPart.isEmpty() || intPart.any { !it.isDigit() }) return null
                if (cents.isEmpty() || cents.length > 2 || cents.any { !it.isDigit() }) return null
                // A dotted integer part must be grouped in threes ("1.234", not "12.34").
                if (parts[0].contains(".") && !Regex("""\d{1,3}(\.\d{3})+""").matches(parts[0])) return null
                intPart + cents.padEnd(2, '0')
            }
            else -> {
                if (raw.any { !it.isDigit() }) return null
                raw + "00"
            }
        }
        return normalized.toLongOrNull()?.takeIf { it in 0..100_000_000L }
    }

    /** Integer cents -> the editable pt-BR text without the symbol: 9990 -> "99,90". */
    fun formatCostText(cents: Long): String {
        val reais = cents / 100
        val rest = (cents % 100).toInt()
        val grouped = reais.toString().reversed().chunked(3).joinToString(".").reversed()
        return "$grouped,${rest.toString().padStart(2, '0')}"
    }

    /** First field problem of the draft, in pt-BR, or null when the draft can be sent. */
    fun validationError(draft: PartDraft): String? {
        if (draft.name.isBlank()) return "Informe o nome da peça, por exemplo «Sensor de temperatura»."
        if (draft.equipmentId.isNullOrBlank()) {
            return "Selecione a máquina em que a peça foi usada."
        }
        if (parseCostToCents(draft.costText) == null) {
            return "Informe o custo da peça em reais, por exemplo 99,90."
        }
        return null
    }

    fun toInput(draft: PartDraft, entryId: String): PartInputDto? {
        if (validationError(draft) != null) return null
        return PartInputDto(
            entryId = entryId,
            equipmentId = draft.equipmentId!!,
            name = draft.name.trim(),
            costCents = parseCostToCents(draft.costText)!!,
            notes = draft.notes.trim().ifBlank { null },
        )
    }

    fun toUpdate(draft: PartDraft): PartUpdateDto? {
        if (validationError(draft) != null) return null
        return PartUpdateDto(
            equipmentId = draft.equipmentId!!,
            name = draft.name.trim(),
            costCents = parseCostToCents(draft.costText)!!,
            notes = draft.notes.trim().ifBlank { null },
            version = draft.editingVersion,
        )
    }

    /** Loads a stored part into the form. */
    fun draftFrom(part: PartDto): PartDraft = PartDraft(
        editingId = part.id,
        editingVersion = part.version,
        name = part.name,
        equipmentId = part.equipmentId,
        costText = formatCostText(part.costCents),
        notes = part.notes ?: "",
    )

    /**
     * A blank draft: when the client has exactly one machine it comes
     * pre-selected, the same rule the web applies (PR #46) — with several,
     * the choice stays explicit.
     */
    fun blankDraft(equipmentIds: List<String>): PartDraft =
        PartDraft(equipmentId = equipmentIds.singleOrNull())
}
