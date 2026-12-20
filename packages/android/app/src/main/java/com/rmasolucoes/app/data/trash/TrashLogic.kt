package com.rmasolucoes.app.data.trash

import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.PurgeResultDto
import com.rmasolucoes.app.core.network.TrashDto
import java.time.Instant
import java.time.format.DateTimeFormatter

/**
 * Pure Lixeira logic (Fase 2, increment 4): the web panel's own rules,
 * ported from `Trash.jsx` and the purge route — the section labels, the
 * purge confirmations and their scope note, the audit trail's labels,
 * the operator-clock timestamps and the restore order the server
 * demands (the client before its contract). Nothing here deletes or
 * restores anything: it only decides what the screen may offer and how
 * it reads.
 */
object TrashLogic {

    /** The purge sections, exactly the server's `kind` values. */
    const val KIND_CLIENTS = "clients"
    const val KIND_CONTRACTS = "contracts"
    const val KIND_ALL = "all"

    /** The audit page size, the web's own. */
    const val AUDIT_PAGE_SIZE = 100

    private val TIMESTAMP_FORMAT: DateTimeFormatter =
        DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")

    /** «clientes» / «contratos» / «toda a lixeira» — the web's section names. */
    fun kindLabel(kind: String): String = when (kind) {
        KIND_CLIENTS -> "clientes"
        KIND_CONTRACTS -> "contratos"
        else -> "toda a lixeira"
    }

    fun purgeButtonLabel(kind: String): String = "Esvaziar ${kindLabel(kind)}"

    /** How many records a purge of [kind] would remove from this trash. */
    fun purgeCount(trash: TrashDto, kind: String): Int = when (kind) {
        KIND_CLIENTS -> trash.clients.size
        KIND_CONTRACTS -> trash.contracts.size
        else -> trash.clients.size + trash.contracts.size
    }

    fun canPurge(trash: TrashDto, kind: String): Boolean = purgeCount(trash, kind) > 0

    /**
     * Why a purge button is disabled, in the web's words: an operation
     * already running, or the section empty. Null when it may be tapped.
     */
    fun purgeDisabledReason(trash: TrashDto, kind: String, saving: Boolean): String? = when {
        saving -> "Aguarde a operação em andamento na lixeira."
        canPurge(trash, kind) -> null
        kind == KIND_CLIENTS -> "Não há clientes na lixeira para excluir."
        kind == KIND_CONTRACTS -> "Não há contratos na lixeira para excluir."
        else -> "A lixeira está vazia: não há clientes nem contratos para excluir."
    }

    /**
     * The strong purge confirmation text, the web's own: what will be
     * emptied, the scope note (purging clients also purges their trashed
     * contracts — a contract cannot outlive its client), the permanence
     * and the automatic backup the server creates first.
     */
    fun purgeConfirmText(kind: String): String {
        val scope = if (kind == KIND_CLIENTS) {
            " Os contratos desses clientes que já estão na lixeira também serão excluídos."
        } else {
            ""
        }
        return "Esvaziar ${kindLabel(kind)}?$scope " +
            "A exclusão é permanente. Um backup automático será criado antes da operação."
    }

    /** The purge checkbox sentence: the operator states the consequence back. */
    const val PURGE_CHECKBOX_TEXT =
        "Confirmo que a exclusão é definitiva e que os registros não poderão ser recuperados."

    /** The restore question, the web's own, per record kind. */
    fun restoreConfirmText(isClient: Boolean): String =
        if (isClient) "Restaurar este cliente?" else "Restaurar este contrato?"

    /**
     * The restore order the server demands: a contract whose client is
     * still in the Lixeira cannot come back first — its restore button
     * stays disabled with this reason, exactly like the web panel.
     */
    const val RESTORE_CLIENT_FIRST_TEXT = "É necessário restaurar o cliente primeiro."

    /** The contract's billing label, as the web's trash list reads it. */
    fun contractBillingLabel(billingMode: String): String =
        if (billingMode == "RETAINER_WITH_INCLUDED_VISITS") {
            "Abono com visitas incluídas"
        } else {
            "Por hora desde a primeira visita"
        }

    /** «Excluído em … · Operador: …» — the web's row detail, with its honest fallback. */
    fun deletedLine(deletedAt: String?, deletedByName: String?): String =
        "Excluído em ${timestampLabel(deletedAt)} · Operador: ${deletedByName?.takeIf { it.isNotBlank() } ?: "Não informado"}"

    /**
     * The stored UTC instant on the operator's clock (America/Sao_Paulo),
     * like every other time in the panel — the web learned this the hard
     * way (auditoria 17/12, H14). Unparseable values say so.
     */
    fun timestampLabel(iso: String?): String {
        val instant = iso?.let { runCatching { Instant.parse(it) }.getOrNull() }
            ?: return "Data indisponível"
        return TIMESTAMP_FORMAT.format(instant.atZone(BrFormat.OPERATOR_ZONE))
    }

    /** The audit action's reading, the web's labels; unknown actions keep the server's code. */
    fun auditActionLabel(action: String): String = when (action) {
        "client.trashed" -> "Cliente movido para a lixeira"
        "client.restored" -> "Cliente restaurado"
        "client.purged" -> "Cliente excluído definitivamente"
        "contract.trashed" -> "Contrato movido para a lixeira"
        "contract.restored" -> "Contrato restaurado"
        "contract.purged" -> "Contrato excluído definitivamente"
        "part.created" -> "Peça criada"
        "part.updated" -> "Peça atualizada"
        "part.deleted" -> "Peça excluída"
        "part.photo_added" -> "Foto adicionada"
        "part.photo_deleted" -> "Foto excluída"
        else -> action
    }

    fun auditEntityLabel(entity: String): String = when (entity) {
        "client" -> "Cliente"
        "contract" -> "Contrato"
        "part" -> "Peça"
        else -> entity
    }

    /** The audit row's short record id, the web's shape. */
    fun shortId(id: String?): String =
        id?.takeIf { it.isNotBlank() }?.let { "${it.take(8)}…" } ?: "—"

    /** A full page of audit means there may be more behind «Carregar mais». */
    fun auditHasMore(lastPageSize: Int): Boolean = lastPageSize == AUDIT_PAGE_SIZE

    /** The one-line purge outcome the operator reads after emptying a section. */
    fun purgeResultNotice(result: PurgeResultDto): String {
        val parts = mutableListOf<String>()
        if (result.removed.clients > 0) {
            parts += if (result.removed.clients == 1) "1 cliente" else "${result.removed.clients} clientes"
        }
        if (result.removed.contracts > 0) {
            parts += if (result.removed.contracts == 1) "1 contrato" else "${result.removed.contracts} contratos"
        }
        val total = result.removed.clients + result.removed.contracts
        return if (parts.isEmpty()) {
            "Nada foi removido: a lixeira já estava vazia."
        } else {
            "Exclusão definitiva concluída: ${parts.joinToString(" e ")} " +
                if (total == 1) "removido." else "removidos."
        }
    }
}
