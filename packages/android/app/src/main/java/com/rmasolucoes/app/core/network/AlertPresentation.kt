package com.rmasolucoes.app.core.network

/**
 * How an alert reads on screen: a short bold [title] that names the problem,
 * a brief [body] (about two lines: what happened and what to do) and the
 * server's full text kept in [detail], shown only behind «Ver detalhes».
 * The long running red paragraphs the operator used to read twice are gone;
 * nothing the server said is lost, it is one tap away instead of wall text.
 */
data class AlertContent(
    val title: String,
    val body: String,
    val detail: String? = null,
)

/** Presentation rules for alerts built from a single already-worded message. */
object AlertPresentation {

    private val ISO_DATE = Regex("""\d{4}-\d{2}-\d{2}""")

    /** "2025-12-01" in the server's detail reads "01/12/2025" for the operator. */
    fun isoDateToBr(iso: String): String {
        val parts = iso.split("-")
        return if (parts.size == 3) "${parts[2]}/${parts[1]}/${parts[0]}" else iso
    }

    fun firstIsoDate(text: String): String? = ISO_DATE.find(text)?.value

    /**
     * Splits a catalogue message into title/body/detail. Known shapes get
     * their own short reading; anything else keeps its first sentence as the
     * body and the whole message as the expandable detail.
     */
    fun fromMessage(message: String, title: String = "Algo não deu certo"): AlertContent {
        val text = message.trim()
        return when {
            text == AuthErrorMessages.UNKNOWN ->
                AlertContent("Não foi possível concluir", "Tente novamente em alguns instantes.")

            text == AuthErrorMessages.SESSION_ENDED ->
                AlertContent("Sessão encerrada", text)

            text.startsWith("Sem conexão") ->
                AlertContent(
                    title = "Sem conexão",
                    body = "Verifique sua internet e tente novamente.",
                    detail = text.takeIf { it != AuthErrorMessages.NETWORK },
                )

            text.contains("vigência de tarifas") -> {
                val brDate = firstIsoDate(text)?.let { isoDateToBr(it) }
                AlertContent(
                    title = "Sem vigência de tarifas",
                    body = if (brDate != null) {
                        "Não há vigência para $brDate. Cadastre uma vigência que cubra a data."
                    } else {
                        "Não há vigência de tarifas para a data da visita."
                    },
                    detail = text,
                )
            }

            text.length <= 130 -> AlertContent(title, text)

            else -> {
                val cut = text.indexOf(". ")
                val body = if (cut in 1..130) text.substring(0, cut + 1) else text.take(130).trimEnd() + "…"
                AlertContent(title, body, detail = text)
            }
        }
    }

    /**
     * The form shows ONE alert: when a save attempt already answered, its
     * alert replaces the preview's — same cause, never the same text twice.
     */
    fun formAlert(saveAlert: AlertContent?, previewAlert: AlertContent?): AlertContent? =
        saveAlert ?: previewAlert
}

/**
 * The Lançamentos alerts: short titles and bodies written from the server's
 * stable codes, with the catalogue's full sentence ([EntryErrorMessages])
 * preserved verbatim as the expandable detail.
 */
object EntryAlerts {

    fun previewAlert(code: String?, serverMessage: String?, detail: String?, attendance: String): AlertContent {
        if (code == "missing_rate_schedule") {
            val full = EntryErrorMessages.forPreview(code, serverMessage, detail, attendance)
            return missingSchedule(
                full = full,
                serverDetail = detail,
                billed = attendance == "BILLED",
                saved = false,
            )
        }
        return alert(code, serverMessage, detail)
    }

    fun saveAlert(code: String?, serverMessage: String?, detail: String?): AlertContent {
        if (code == "missing_rate_schedule") {
            val full = EntryErrorMessages.forSave(code, serverMessage, detail)
            return missingSchedule(full = full, serverDetail = detail, billed = true, saved = true)
        }
        return alert(code, serverMessage, detail)
    }

    fun alert(code: String?, serverMessage: String? = null, detail: String? = null): AlertContent {
        val full = EntryErrorMessages.forError(code, serverMessage, detail)
        fun content(title: String, body: String) = AlertContent(title, body, full.takeIf { it != body })
        return when (code) {
            "missing_rate_schedule" ->
                missingSchedule(full = full, serverDetail = detail, billed = false, saved = false)

            "quota_shift_requires_rate" -> content(
                "Outra visita ficaria sem vigência",
                serverMessage?.takeIf { it.isNotBlank() }
                    ?: "Esta visita faria outra visita do mês virar excedente e não há vigência que cubra a data dela.",
            )

            "duplicate_visit" -> content(
                "Visita repetida",
                serverMessage?.takeIf { it.isNotBlank() }
                    ?: "Já existe uma visita com a mesma data, o mesmo horário e o mesmo tipo.",
            )

            "closed_month_immutable" -> content(
                "Mês fechado",
                "Este mês está fechado e não permite alterar lançamentos.",
            )

            "entry_has_parts" -> content(
                "Há peças vinculadas",
                "Este lançamento tem peças vinculadas. Exclua as peças e tente de novo.",
            )

            "entry_has_attachments" -> content(
                "Há anexos vinculados",
                "Este lançamento tem anexos vinculados. Exclua os anexos e tente de novo.",
            )

            "invalid_holiday" -> content(
                "Feriado não cadastrado",
                "O dia marcado como feriado não está no calendário de feriados.",
            )

            "invalid_visit_times" -> content(
                "Horários da visita",
                detail?.takeIf { it.isNotBlank() } ?: "Informe os horários de início e fim da visita.",
            )

            "duplicate_equipment" -> AlertContent("Equipamento repetido", full)
            "equipment_client_mismatch" -> AlertContent("Equipamento de outro cliente", full)
            "charge_treatment_required" -> AlertContent("Tratamento da cobrança", full)
            "charge_treatment_not_supported" -> AlertContent("Tratamento não se aplica", full)
            "invalid_request" -> AlertContent("Confira os campos", full)
            "not_found", "contract_not_found" -> AlertContent("Registro não encontrado", full)

            else -> AlertPresentation.fromMessage(full, title = authTitle(code))
        }
    }

    private fun missingSchedule(full: String, serverDetail: String?, billed: Boolean, saved: Boolean): AlertContent {
        val iso = serverDetail?.let { AlertPresentation.firstIsoDate(it) }
            ?: AlertPresentation.firstIsoDate(full)
        val when_ = iso?.let { "para ${AlertPresentation.isoDateToBr(it)}" } ?: "para a data da visita"
        val body = when {
            saved -> "O lançamento não foi salvo: não há vigência $when_. Cadastre uma vigência que cubra a data."
            billed -> "Não há vigência $when_ — o lançamento não será salvo. Cadastre uma vigência que cubra a data."
            else -> "Não há vigência $when_. Cadastre uma vigência que cubra a data e tente novamente."
        }
        return AlertContent(
            title = "Sem vigência de tarifas",
            body = body,
            detail = full.takeIf { it != body },
        )
    }

    private fun authTitle(code: String?): String = when (code) {
        "invalid_credentials" -> "Não foi possível entrar"
        "invalid_mfa_code", "invalid_recovery_code" -> "Código não aceito"
        "invalid_mfa_challenge" -> "Verificação expirada"
        "too_many_requests" -> "Muitas tentativas"
        "invalid_refresh_token", "session_expired", "unauthorized" -> "Sessão encerrada"
        else -> "Algo não deu certo"
    }
}

/**
 * The Clientes alerts (Fase 2, increment 1): short titles over the
 * catalogue's sentences ([ClientErrorMessages]), which mirror the web
 * panel's wording for the same server codes. In the form, a CNPJ conflict
 * is a field error instead (like the web wizard); this card covers the
 * surfaces without a field to blame — above all the Lixeira refusals.
 */
object ClientAlerts {

    fun alert(code: String?, serverMessage: String? = null): AlertContent {
        val full = ClientErrorMessages.forError(code, serverMessage)
        fun content(title: String, body: String) = AlertContent(title, body, full.takeIf { it != body })
        return when (code) {
            "cnpj_already_used" -> content(
                "CNPJ já cadastrado",
                serverMessage?.takeIf { it.isNotBlank() } ?: full,
            )
            "client_has_contracts" -> content("Cliente com contratos", full)
            "client_has_equipments" -> content("Cliente com equipamentos", full)
            "not_found" -> content("Registro não encontrado", full)
            else -> AlertPresentation.fromMessage(full)
        }
    }
}
