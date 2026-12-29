package com.rmasolucoes.app.core.network

import com.rmasolucoes.app.core.format.BrFormat

/**
 * The bounded error catalogue for Fechamento (plan §7), mirroring the web
 * panel's own wording for the same stable server codes: the operator reads
 * the same sentence on both apps, and raw codes never reach the screen.
 * Where the server sends its own actionable pt-BR `message`, that text
 * wins; the structured extras (missing cents, expected values) are quoted
 * with the server's own numbers, never recomputed.
 */
object ClosingErrorMessages {

    fun forError(body: ClosingErrorBody?): String {
        val code = body?.error
        val serverMessage = body?.message?.takeIf { it.isNotBlank() }
        return when (code) {
            "invoice_below_calculated_total" -> {
                val missing = body.missingCents
                val invoice = body.invoiceTotalCents
                val total = body.frozenTotalCents
                if (missing != null && invoice != null && total != null) {
                    "Faltam ${BrFormat.brl(missing)}: fatura externa ${BrFormat.brl(invoice)} · " +
                        "total apurado ${BrFormat.brl(total)}. Corrija ou reemita a fatura, ou reabra o " +
                        "fechamento para corrigir o cálculo: enquanto faltar valor, o fechamento não pode " +
                        "ser marcado como faturado nem pago. Nenhuma alteração foi feita."
                } else {
                    serverMessage
                        ?: "A fatura externa está abaixo do total apurado e falta valor a cobrar. Nenhuma alteração foi feita."
                }
            }
            "closing_exists" ->
                "Já existe um fechamento para este mês. Atualize a tela para vê-lo; nenhum outro foi criado."
            "invalid_transition" ->
                "Esta ação não é permitida no estado atual do fechamento. Atualize a tela e tente novamente."
            "payment_validation_required" ->
                "O pagamento é registrado pelo formulário de pagamento do fechamento, com a fatura e o comprovante conferidos."
            "invoice_required" -> serverMessage
                ?: "Registre a fatura externa antes de marcar o fechamento como pago."
            "closing_not_frozen" ->
                "O fechamento está em rascunho. Envie para conferência antes de registrar a fatura externa."
            "paid_closing_immutable" -> serverMessage
                ?: "A fatura de um fechamento pago não pode ser alterada. Reabra o fechamento para corrigir a fatura."
            "invalid_closing_snapshot" -> serverMessage
                ?: "O valor congelado do fechamento é inválido. Reabra o fechamento e envie de novo antes de continuar."
            "client_cnpj_required" -> serverMessage
                ?: "Complete o CNPJ do cliente antes de registrar o pagamento."
            "client_cnpj_invalid" -> serverMessage
                ?: "Corrija o CNPJ do cliente antes de registrar o pagamento."
            "payer_cnpj_mismatch" -> {
                val expected = body.expectedCnpj?.let { formatCnpj(it) }
                val provided = body.providedCnpj?.let { formatCnpj(it) }
                if (expected != null && provided != null) {
                    "O CNPJ de quem pagou ($provided) não é o CNPJ do cliente ($expected). " +
                        "Confira o comprovante: o pagamento só é registrado com o CNPJ do cliente."
                } else {
                    "O CNPJ de quem pagou não é o CNPJ do cliente. Confira o comprovante e tente novamente."
                }
            }
            "payment_amount_mismatch" -> {
                val expected = body.expectedCents
                val provided = body.providedCents
                if (expected != null && provided != null) {
                    "O valor recebido (${BrFormat.brl(provided)}) precisa ser exatamente o total da " +
                        "fatura (${BrFormat.brl(expected)}). Confira o comprovante e tente novamente."
                } else {
                    "O valor recebido precisa ser exatamente o total da fatura. Confira o comprovante e tente novamente."
                }
            }
            "pix_reference_reused" ->
                "Esta referência PIX já foi usada em outro pagamento. Confira o comprovante e informe a referência deste pagamento."
            "repayment_confirmation_required" -> serverMessage
                ?: "Confirme o histórico de pagamentos antes de registrar um novo pagamento."
            "legacy_history_conflict" -> serverMessage
                ?: "O histórico de pagamentos deste fechamento está inconsistente. Nenhuma alteração foi feita."
            "closing_busy" -> serverMessage
                ?: "Fechamento ocupado. Tente novamente."
            "invalid_payment_term" ->
                "O prazo de pagamento do contrato está inválido. Corrija o contrato em Clientes › Contrato › Editar e tente novamente."
            "pdf_generation_failed" -> body.detail?.takeIf { it.isNotBlank() } ?: serverMessage
                ?: "Não foi possível gerar o PDF do fechamento. O fechamento continua salvo; tente novamente."
            "invalid_request" -> "Confira os campos informados e tente novamente."
            "not_found" -> "O fechamento não foi encontrado. Atualize a tela e tente novamente."
            else -> serverMessage ?: AuthErrorMessages.forCode(code)
        }
    }

    /** "11222333000181" -> "11.222.333/0001-81"; anything else is shown as typed. */
    fun formatCnpj(raw: String): String {
        val digits = raw.filter { it.isLetterOrDigit() }
        return if (digits.length == 14) {
            "${digits.substring(0, 2)}.${digits.substring(2, 5)}.${digits.substring(5, 8)}/" +
                "${digits.substring(8, 12)}-${digits.substring(12, 14)}"
        } else {
            raw
        }
    }

    /**
     * Santa Clara (29/12): the operator often types the PIX reference already
     * carrying its «PIX» prefix, so painting «PIX {reference}» over it
     * duplicated the word («PIXPIX…»). The prefix is only added when the
     * reference does not already start with it — the web's same rule.
     */
    fun pixReferenceLabel(reference: String): String {
        val text = reference.trim()
        return if (text.startsWith("PIX", ignoreCase = true)) text else "PIX $text"
    }
}

/**
 * The Fechamento alerts: short titles and bodies written from the server's
 * stable codes, with the catalogue's full sentence ([ClosingErrorMessages])
 * preserved verbatim as the expandable detail — one panel per event, never
 * the long red wall twice (Wilkin's alert rule of 19/12/2026).
 */
object ClosingAlerts {

    fun alert(error: ClosingApiException): AlertContent {
        val body = error.body
        val full = ClosingErrorMessages.forError(body)
        fun content(title: String, short: String) =
            AlertContent(title, short, full.takeIf { it != short })
        return when (body?.error) {
            "invoice_below_calculated_total" -> {
                val missing = body.missingCents
                val total = body.frozenTotalCents
                content(
                    "Falta valor na fatura",
                    if (missing != null && total != null) {
                        "Faltam ${BrFormat.brl(missing)} para o total apurado de ${BrFormat.brl(total)}. " +
                            "Corrija ou reemita a fatura; nada foi alterado."
                    } else {
                        "A fatura externa está abaixo do total apurado. Corrija ou reemita a fatura; nada foi alterado."
                    },
                )
            }
            "payer_cnpj_mismatch" -> content(
                "CNPJ do pagador diferente",
                "O CNPJ do comprovante não é o CNPJ do cliente. Confira quem pagou e tente de novo.",
            )
            "payment_amount_mismatch" -> content(
                "Valor diferente da fatura",
                "O valor recebido precisa ser exatamente o total da fatura. Confira o comprovante.",
            )
            "pix_reference_reused" -> content(
                "Referência PIX já usada",
                "Esta referência já consta em outro pagamento. Confira o comprovante deste pagamento.",
            )
            "repayment_confirmation_required" -> content(
                "Confirme o histórico",
                "Revise os pagamentos anteriores deste fechamento e confirme antes de registrar um novo.",
            )
            "legacy_history_conflict" -> content(
                "Histórico inconsistente",
                "O histórico de pagamentos deste fechamento está inconsistente e nada foi alterado.",
            )
            "invoice_required" -> content(
                "Fatura não registrada",
                "Registre a fatura externa antes de registrar o pagamento.",
            )
            "closing_not_frozen" -> content(
                "Fechamento em rascunho",
                "Envie para conferência antes de registrar a fatura externa.",
            )
            "paid_closing_immutable" -> content(
                "Fechamento já pago",
                "A fatura de um fechamento pago não muda. Reabra o fechamento para corrigir.",
            )
            "invalid_transition" -> content(
                "Ação não permitida agora",
                "O estado do fechamento não permite esta ação. Atualize a tela e tente de novo.",
            )
            "closing_exists" -> content(
                "Fechamento já existe",
                "Este mês já tem um fechamento. Atualize a tela para vê-lo.",
            )
            "closing_busy" -> content(
                "Fechamento ocupado",
                "Tente novamente em alguns instantes.",
            )
            "client_cnpj_required", "client_cnpj_invalid" -> content(
                "CNPJ do cliente incompleto",
                "Complete ou corrija o CNPJ do cliente em Clientes › Editar cliente antes de registrar o pagamento.",
            )
            "pdf_generation_failed" -> content(
                "PDF não gerado",
                "Não foi possível gerar o PDF agora. O fechamento continua salvo; tente novamente.",
            )
            else -> AlertPresentation.fromMessage(full, title = titleFor(body?.error))
        }
    }

    private fun titleFor(code: String?): String = when (code) {
        "invalid_credentials" -> "Não foi possível entrar"
        "invalid_refresh_token", "session_expired", "unauthorized" -> "Sessão encerrada"
        "too_many_requests" -> "Muitas tentativas"
        "not_found" -> "Registro não encontrado"
        "invalid_request" -> "Confira os campos"
        else -> "Algo não deu certo"
    }
}
