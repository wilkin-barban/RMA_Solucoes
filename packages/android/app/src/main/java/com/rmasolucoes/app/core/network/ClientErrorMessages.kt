package com.rmasolucoes.app.core.network

/**
 * The bounded error catalogue for Clientes (Fase 2, increment 1), mirroring
 * the web panel's own wording for the same stable server codes
 * (`parameterError` in the web client): the operator reads the same sentence
 * on both apps, and raw codes never reach the screen. The CNPJ conflict is
 * the server's own sentence — it names the client that already owns the
 * number, or says it sits in the Lixeira and must be restored instead — so
 * that text always wins.
 */
object ClientErrorMessages {

    fun forError(code: String?, serverMessage: String? = null): String =
        when (code) {
            "cnpj_already_used" -> serverMessage?.takeIf { it.isNotBlank() }
                ?: "Este CNPJ já está cadastrado para outro cliente. Confira o número e tente novamente."
            "client_has_contracts" ->
                "Não é possível excluir o cliente: existem contratos vinculados."
            "client_has_equipments" ->
                "Não é possível excluir o cliente: existem equipamentos vinculados."
            "client_not_deleted" ->
                "Este cliente não está na Lixeira."
            "invalid_request" -> "Confira os campos informados e tente novamente."
            "not_found" ->
                "O registro não foi encontrado. Atualize a lista e tente novamente."
            else -> serverMessage?.takeIf { it.isNotBlank() } ?: AuthErrorMessages.forCode(code)
        }
}

/** A Clientes API refusal with the server's own message kept, for the catalogue above. */
class ClientApiException(
    val httpStatus: Int,
    val code: String?,
    val serverMessage: String?,
) : Exception("HTTP $httpStatus ${code ?: ""}".trim()) {

    val userMessage: String get() = ClientErrorMessages.forError(code, serverMessage)
}
