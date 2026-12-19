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

    /** Client-side password rules, mirroring the server's schema (min 8). */
    fun passwordProblem(current: String, new: String, confirmation: String): String? = when {
        current.isEmpty() -> "Informe a senha atual."
        new.length < 8 -> "A nova senha precisa de pelo menos 8 caracteres."
        new == current -> "A nova senha é igual à atual. Escolha uma senha diferente."
        new != confirmation -> "A confirmação não confere com a nova senha."
        else -> null
    }
}
