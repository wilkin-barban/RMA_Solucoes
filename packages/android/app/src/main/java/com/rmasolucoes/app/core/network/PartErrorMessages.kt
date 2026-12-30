package com.rmasolucoes.app.core.network

/**
 * The bounded error catalogue for Peças e fotos (plan §7), for the stable
 * codes of `packages/backend/src/routes/parts.js`. Where the server sends
 * its own actionable pt-BR `message` (photo limit, duplicate, too large),
 * that text wins — it names the exact side or limit, like the web panel.
 * Raw codes never reach the screen.
 */
object PartErrorMessages {

    /** Server photos per side (BEFORE/AFTER): the backend's own limit. */
    const val MAX_PHOTOS_PER_KIND: Int = 5

    fun forError(code: String?, serverMessage: String? = null): String = when (code) {
        "closing_closed" ->
            "Este mês está fechado e não permite alterar peças nem fotos. Nenhuma alteração foi realizada."
        "photo_limit_reached" -> serverMessage?.takeIf { it.isNotBlank() }
            ?: "Esta coluna já tem o máximo de $MAX_PHOTOS_PER_KIND fotos. Exclua uma foto para adicionar outra."
        "photo_duplicate" -> serverMessage?.takeIf { it.isNotBlank() }
            ?: "Esta foto já está nesta coluna. Exclua a foto repetida ou escolha outra imagem."
        "file_too_large" -> serverMessage?.takeIf { it.isNotBlank() }
            ?: "A foto excede 10 MB. Escolha um arquivo menor e tente novamente."
        "unsupported_media_type" ->
            "Este arquivo não é uma foto válida. Escolha uma imagem JPEG ou PNG e tente novamente."
        "file_required" ->
            "Nenhuma foto foi recebida. Escolha a foto novamente e tente enviar."
        "invalid_kind" ->
            "Não foi possível identificar se a foto é do Antes ou do Depois. Tente novamente."
        "part_version_conflict" ->
            "Esta peça foi alterada em outro lugar enquanto você editava. A lista foi atualizada: confira os dados e tente salvar novamente."
        "equipment_client_mismatch" ->
            "O equipamento selecionado não pertence a este cliente. Atualize a lista e tente novamente."
        "equipment_not_linked" ->
            "O equipamento selecionado não está vinculado a este lançamento. Atualize a lista e tente novamente."
        "arquivo_local_ausente" ->
            "O arquivo desta foto não está mais neste aparelho e ela não chegou ao servidor. Tire a foto novamente ou descarte este item da fila."
        "entry_required" ->
            "O lançamento desta peça não foi encontrado. Atualize a lista e tente novamente."
        "invalid_request" -> "Confira os campos informados e tente novamente."
        "not_found" ->
            "O registro não foi encontrado. Atualize a lista e tente novamente."
        else -> serverMessage?.takeIf { it.isNotBlank() } ?: AuthErrorMessages.forCode(code)
    }

    /** The short alert title for a part/photo refusal (AppAlertCard reads title + body). */
    fun titleFor(code: String?): String = when (code) {
        "closing_closed" -> "Mês fechado"
        "photo_limit_reached" -> "Limite de fotos atingido"
        "photo_duplicate" -> "Foto repetida"
        "file_too_large" -> "Foto muito grande"
        "unsupported_media_type" -> "Arquivo não é foto"
        "part_version_conflict" -> "Peça alterada em outro lugar"
        "arquivo_local_ausente" -> "Arquivo da foto não encontrado"
        else -> "Algo não deu certo"
    }
}

/** A parts/photos API refusal with the server's own message kept, for the catalogue above. */
class PartApiException(
    val httpStatus: Int,
    val code: String?,
    val serverMessage: String?,
    /** The photo side the refusal refers to, when the server names one. */
    val kind: String? = null,
) : Exception("HTTP $httpStatus ${code ?: ""}".trim()) {

    val userMessage: String get() = PartErrorMessages.forError(code, serverMessage)
}
