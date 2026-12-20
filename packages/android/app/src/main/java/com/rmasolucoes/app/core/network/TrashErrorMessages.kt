package com.rmasolucoes.app.core.network

/**
 * The bounded error catalogue for the Lixeira (Fase 2, increment 4),
 * mirroring the web panel's own wording for the same stable server codes
 * (`parameterError` in the web client): the operator reads the same
 * sentence on both apps, and raw codes never reach the screen. The CNPJ
 * conflict is the server's own sentence — it names the client that
 * already owns the number — so that text always wins, exactly like in
 * Clientes.
 */
object TrashErrorMessages {

    fun forError(code: String?, serverMessage: String? = null): String =
        when (code) {
            "cnpj_already_used" -> serverMessage?.takeIf { it.isNotBlank() }
                ?: "Este CNPJ já está cadastrado para outro cliente. Confira o número e tente novamente."
            "client_trashed" ->
                "O contrato não foi restaurado porque seu cliente está na lixeira. " +
                    "Restaure o cliente primeiro e tente novamente."
            "purge_blocked" ->
                "Não é possível esvaziar clientes que ainda possuem contratos em uso. " +
                    "Mova os contratos para a lixeira primeiro."
            "purge_failed" ->
                "Não foi possível esvaziar a lixeira. Nada foi removido; tente novamente."
            "backup_stale" ->
                "A lixeira mudou durante a operação e nada foi removido. Tente novamente."
            "client_not_deleted" ->
                "Este cliente não está na Lixeira. Atualize a lista e tente novamente."
            "contract_not_deleted" ->
                "Este contrato não está na Lixeira. Atualize a lista e tente novamente."
            "invalid_request" -> "Confira os dados informados e tente novamente."
            "not_found" ->
                "O registro não foi encontrado. Atualize a lista e tente novamente."
            else -> serverMessage?.takeIf { it.isNotBlank() } ?: AuthErrorMessages.forCode(code)
        }
}

/** A Lixeira API refusal with the server's own message kept, for the catalogue above. */
class TrashApiException(
    val httpStatus: Int,
    val code: String?,
    val serverMessage: String?,
) : Exception("HTTP $httpStatus ${code ?: ""}".trim()) {

    val userMessage: String get() = TrashErrorMessages.forError(code, serverMessage)
}
