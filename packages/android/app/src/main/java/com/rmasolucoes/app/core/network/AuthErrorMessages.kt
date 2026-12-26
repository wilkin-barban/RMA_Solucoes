package com.rmasolucoes.app.core.network

/**
 * The bounded error catalogue for the sign-in flow (plan §7): the server's
 * stable `error` codes are mapped to one clear, actionable pt-BR sentence.
 * Raw codes and technical texts are never shown to the operator.
 */
object AuthErrorMessages {

    const val NETWORK: String = "Sem conexão com o servidor. Verifique sua internet e tente novamente."
    const val UNKNOWN: String = "Não foi possível concluir agora. Tente novamente."
    const val SESSION_ENDED: String = "Sua sessão terminou. Entre novamente."

    /**
     * The 429 answer (audit M2, Android side): when the server says how
     * long the wait is (`Retry-After`), the message states that wait
     * instead of guessing «alguns minutos» — the backend limiter counts
     * windows of up to fifteen minutes, and the operator deserves the
     * real number. Without the header, the generic sentence stands.
     */
    fun forRateLimit(retryAfterSec: Long?): String {
        val wait = retryAfterSec?.takeIf { it > 0 }?.let(::humanWait)
            ?: return forCode("too_many_requests")
        return "Muitas tentativas em pouco tempo. Aguarde $wait e tente novamente."
    }

    private fun humanWait(totalSec: Long): String = when {
        totalSec == 1L -> "1 segundo"
        totalSec < 60 -> "$totalSec segundos"
        else -> {
            val minutes = (totalSec + 59) / 60
            if (minutes == 1L) "1 minuto" else "$minutes minutos"
        }
    }

    fun forCode(code: String?): String = when (code) {
        "invalid_credentials" -> "E-mail ou senha incorretos. Confira os dados e tente novamente."
        "invalid_mfa_code" -> "Código de verificação incorreto. Confira o código no seu aplicativo autenticador e tente novamente."
        "invalid_mfa_challenge" -> "A verificação expirou. Entre novamente para receber um novo código."
        "invalid_recovery_code" -> "Código de recuperação inválido ou já usado. Tente outro código."
        "too_many_requests" -> "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente."
        "invalid_request" -> "Confira os campos informados e tente novamente."
        "invalid_refresh_token", "session_expired", "unauthorized" -> SESSION_ENDED
        else -> UNKNOWN
    }
}

/** An API refusal the UI can act on: HTTP status plus the stable error code. */
class ApiException(
    val httpStatus: Int,
    val code: String?,
    /** The server's own explanation, when it sends one worth showing verbatim. */
    val serverMessage: String? = null,
    /** The `Retry-After` of a 429, in seconds, when the server sent one. */
    val retryAfterSec: Long? = null,
) : Exception("HTTP $httpStatus ${code ?: ""}".trim()) {

    val userMessage: String
        get() = if (httpStatus == 429) {
            AuthErrorMessages.forRateLimit(retryAfterSec)
        } else {
            AuthErrorMessages.forCode(code)
        }
}

/** The request never reached an answer (offline, DNS, timeout). */
class NetworkException(cause: Throwable? = null) : Exception(AuthErrorMessages.NETWORK, cause) {

    val userMessage: String get() = AuthErrorMessages.NETWORK
}
