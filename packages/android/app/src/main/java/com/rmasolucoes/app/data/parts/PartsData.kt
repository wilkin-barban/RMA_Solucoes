package com.rmasolucoes.app.data.parts

import com.rmasolucoes.app.core.network.PartDto
import com.rmasolucoes.app.core.network.PartInputDto
import com.rmasolucoes.app.data.contracts.ContractFormLogic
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

/** The part form's editable state; the cost stays as masked money text until sent. */
data class PartDraft(
    /** The part being edited; null while the form creates a new one. */
    val editingId: String? = null,
    /** The version the operator read, pinned on update (the server answers 409 on a race). */
    val editingVersion: Int = 0,
    val name: String = "",
    val equipmentId: String? = null,
    /**
     * Cost in the app's one money mask (digits are cents: "18000" reads
     * "180,00"), the same text every other money field carries; converted
     * by [PartFormLogic].
     */
    val costText: String = "",
    val notes: String = "",
)

/** Pure form logic for Peças: the payload and the app's money text. JVM-tested. */
object PartFormLogic {

    /**
     * The cost text's value in integer cents, or null while the field is
     * empty. The text is the app's one money mask — the digits ARE the
     * cents, exactly like the contract, invoice and payment fields
     * ([ContractFormLogic.moneyTextToCents]) — so typing 18000 records
     * R$ 180,00. Until the auditoria Android of 30/12/2026 (H1) this form
     * parsed free pt-BR text as REAIS ("18000" = R$ 18.000,00): the habit
     * every other field teaches silently multiplied a part's cost by 100.
     */
    fun parseCostToCents(text: String): Long? = ContractFormLogic.moneyTextToCents(text)

    /** Integer cents -> the editable masked text without the symbol: 9990 -> "99,90". */
    fun formatCostText(cents: Long): String = ContractFormLogic.centsToMoneyText(cents)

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
