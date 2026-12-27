package com.rmasolucoes.app.data.entries

import com.rmasolucoes.app.core.network.EntriesGateway
import com.rmasolucoes.app.core.network.EntryAttachmentDto
import com.rmasolucoes.app.data.session.SessionManager
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Anexos de um lançamento (auditoria Android 2026-12, Fase 6): as imagens
 * que são a evidência da visita, contra os endpoints que o backend já tinha
 * e que o painel web congela com o mês. A lista não tem endpoint próprio:
 * vem dentro da leitura individual do lançamento (`GET /api/entries/:id`),
 * que é a verdade do servidor após cada alta ou baixa.
 *
 * Sem cache local: os anexos são evidência viva do mês, e as escritas nunca
 * são enfileiradas offline (a mesma regra dos lançamentos) — sem conexão, a
 * leitura e as ações falham com a mensagem de rede e nada fica persistido.
 */
@Singleton
class AttachmentsRepository @Inject constructor(
    private val gateway: EntriesGateway,
    private val sessionManager: SessionManager,
) {

    /** The entry's attachments, read from the server's own entry payload. */
    suspend fun attachments(entryId: String): List<EntryAttachmentDto> {
        val token = sessionManager.validAccessToken()
        return gateway.entry(token, entryId).attachments
    }

    /** Uploads one already-compressed JPEG image; the server's created row comes back. */
    suspend fun upload(entryId: String, bytes: ByteArray): EntryAttachmentDto {
        val token = sessionManager.validAccessToken()
        return gateway.uploadAttachment(token, entryId, bytes)
    }

    /** The attachment's bytes, for the thumbnail, the viewer and opening outside the app. */
    suspend fun bytes(entryId: String, attachmentId: String): ByteArray {
        val token = sessionManager.validAccessToken()
        return gateway.attachmentBytes(token, entryId, attachmentId)
    }

    suspend fun delete(entryId: String, attachmentId: String) {
        val token = sessionManager.validAccessToken()
        gateway.deleteAttachment(token, entryId, attachmentId)
    }
}
