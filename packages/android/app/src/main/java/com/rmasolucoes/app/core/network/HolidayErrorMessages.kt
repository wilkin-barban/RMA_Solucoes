package com.rmasolucoes.app.core.network

/**
 * The bounded error catalogue for Parâmetros — Feriados (Fase 2,
 * increment 5), mirroring the web panel's own wording for the same
 * stable server codes: the operator reads the same sentence on both
 * apps, and raw codes never reach the screen. The version conflict is
 * the server's own sentence — it tells the operator to refresh and
 * review the current values before saving again — so that text always
 * wins, exactly like the CNPJ conflict in Clientes.
 */
object HolidayErrorMessages {

    fun forError(code: String?, serverMessage: String? = null): String =
        when (code) {
            "holiday_version_conflict" -> serverMessage?.takeIf { it.isNotBlank() }
                ?: "O feriado foi alterado por outro operador. Atualize a lista e revise os valores atuais antes de salvar novamente."
            "invalid_request" -> "Confira os dados informados e tente novamente."
            "not_found" ->
                "O feriado não foi encontrado. Atualize a lista e tente novamente."
            else -> serverMessage?.takeIf { it.isNotBlank() } ?: AuthErrorMessages.forCode(code)
        }
}

/** A Feriados API refusal with the server's own message kept, for the catalogue above. */
class HolidayApiException(
    val httpStatus: Int,
    val code: String?,
    val serverMessage: String?,
) : Exception("HTTP $httpStatus ${code ?: ""}".trim()) {

    val userMessage: String get() = HolidayErrorMessages.forError(code, serverMessage)
}
