package com.rmasolucoes.app.feature.account

import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.SessionDto
import java.time.Instant
import java.time.format.DateTimeFormatter

/**
 * How a session reads in Minha Conta (pure, JVM-testable): the Fase 0.2
 * origin told in words, the device name when the session declared one,
 * and the activity dates in the operator's timezone.
 */
object AccountPresentation {

    private val DATE_TIME: DateTimeFormatter = DateTimeFormatter.ofPattern("dd/MM/yyyy 'às' HH:mm")

    /** "Aplicativo Android" or "Navegador web", from the session's sealed origin. */
    fun originLabel(session: SessionDto): String =
        if (session.clientOrigin == "android") "Aplicativo Android" else "Navegador web"

    /** The card's title: the declared device name wins; the origin is the fallback. */
    fun sessionTitle(session: SessionDto): String =
        session.deviceName?.takeIf { it.isNotBlank() } ?: originLabel(session)

    /** One line under the title: where it came from and when it last moved. */
    fun sessionSubtitle(session: SessionDto): String {
        val origin = if (session.deviceName.isNullOrBlank()) {
            null
        } else {
            originLabel(session)
        }
        val activity = formatInstant(session.lastRefreshedAt)?.let { "última atividade $it" }
        return listOfNotNull(origin, activity).joinToString(" · ")
    }

    fun formatInstant(iso: String?): String? {
        if (iso.isNullOrBlank()) return null
        return runCatching {
            DATE_TIME.format(Instant.parse(iso).atZone(BrFormat.OPERATOR_ZONE))
        }.getOrNull()
    }

    private val EMAIL_REGEX = Regex("""^[^@\s]+@[^@\s]+\.[^@\s]+$""")

    /**
     * Client-side profile rules (Fase 2, increment 6), mirroring the
     * server's schema and the web form: a name, a plausible e-mail, and
     * — only when the e-mail changes — the current password, because the
     * e-mail is the login and the server demands proof before moving it.
     */
    fun profileProblem(name: String, email: String, currentEmail: String, currentPassword: String): String? {
        val trimmedEmail = email.trim()
        return when {
            name.isBlank() -> "Informe seu nome."
            trimmedEmail.isEmpty() || !EMAIL_REGEX.matches(trimmedEmail) ->
                "Informe um e-mail válido."
            trimmedEmail.lowercase() != currentEmail.trim().lowercase() && currentPassword.isEmpty() ->
                "Informe a senha atual para alterar o e-mail de acesso."
            else -> null
        }
    }

    /** The 2FA setup code: exactly the authenticator's 6 digits. */
    fun mfaCodeProblem(code: String): String? = when {
        code.isBlank() -> "Informe o código de 6 dígitos do aplicativo autenticador."
        !code.trim().matches(Regex("""^\d{6}$""")) ->
            "O código tem 6 dígitos. Confira no aplicativo autenticador e tente novamente."
        else -> null
    }

    /**
     * The proof the recovery-code regeneration and the 2FA disable
     * demand: the account password plus a current code — the
     * authenticator's 6 digits or one recovery code.
     */
    fun mfaProofProblem(password: String, code: String): String? = when {
        password.isEmpty() -> "Informe a senha atual."
        code.isBlank() -> "Informe o código atual (do autenticador ou um código de recuperação)."
        else -> null
    }

    /**
     * The new-password rules of the recovery flows (vías A y B), where
     * there is no current password to type: the server's minimum and the
     * confirmation. «Igual a la actual» lo dice el servidor (409
     * `password_unchanged`) y lo traduce el catálogo de errores.
     */
    fun newPasswordProblem(new: String, confirmation: String): String? = when {
        new.length < 8 -> "A nova senha precisa de pelo menos 8 caracteres."
        new != confirmation -> "A confirmação não confere com a nova senha."
        else -> null
    }

    /** Client-side password rules, mirroring the server's schema (min 8). */
    fun passwordProblem(current: String, new: String, confirmation: String): String? = when {
        current.isEmpty() -> "Informe a senha atual."
        new.length < 8 -> "A nova senha precisa de pelo menos 8 caracteres."
        new == current -> "A nova senha é igual à atual. Escolha uma senha diferente."
        new != confirmation -> "A confirmação não confere com a nova senha."
        else -> null
    }
}
