package com.rmasolucoes.app.core.network

/**
 * The bounded error catalogue for Lançamentos (plan §7), mirroring the web
 * panel's own wording (`parameterError` in the web client) for the same
 * stable server codes: the operator reads the same sentence on both apps,
 * and raw codes never reach the screen. Where the server sends its own
 * actionable pt-BR text (`detail`/`message`), that text wins — it names the
 * exact date or record the web would name.
 */
object EntryErrorMessages {

    fun forError(code: String?, serverMessage: String? = null, detail: String? = null): String =
        when (code) {
            "missing_rate_schedule" -> detail?.takeIf { it.isNotBlank() }
                ?.let { "O cálculo não foi concluído. $it" }
                ?: "O cálculo não foi concluído porque não há vigência de tarifas para a data da visita cobrada. Cadastre uma vigência em Clientes › Contrato › Vigências e tente novamente."
            "quota_shift_requires_rate" -> serverMessage?.takeIf { it.isNotBlank() }
                ?: "Esta visita faria outra visita do mês virar excedente e não há vigência que cubra a data dela. Cadastre uma vigência em Clientes › Contrato › Vigências ou registre a visita como serviço sem cobrança e tente novamente."
            "duplicate_visit" -> serverMessage?.takeIf { it.isNotBlank() }
                ?: "Já existe uma visita com a mesma data, o mesmo horário e o mesmo tipo. Confira a lista de lançamentos do mês: se foi um lançamento repetido, edite a visita existente."
            "closed_month_immutable" ->
                "Este mês está fechado e não permite alterar lançamentos. Nenhuma alteração foi realizada: o mês continua fechado."
            "closing_closed" ->
                "O mês não está em rascunho. Reabra o fechamento para adicionar ou excluir anexos deste lançamento."
            "unsupported_media_type" ->
                "Anexo inválido. Escolha uma imagem JPEG ou PNG válida."
            "file_required" ->
                "Nenhum arquivo foi enviado. Escolha uma imagem e tente novamente."
            "entry_has_parts" ->
                "Este lançamento possui peças vinculadas e não foi excluído. Abra Peças neste lançamento, exclua as peças e tente excluir o lançamento novamente."
            "entry_has_attachments" ->
                "Este lançamento possui anexos vinculados e não foi excluído. Abra Anexos neste lançamento, exclua os anexos e tente excluir o lançamento novamente."
            "invalid_holiday" ->
                "O dia marcado como feriado não está no calendário de feriados. Confira a data ou desmarque a opção Feriado e tente novamente."
            "invalid_visit_times" -> detail?.takeIf { it.isNotBlank() }
                ?: "Informe os horários de início e fim da visita e tente novamente."
            "duplicate_equipment" ->
                "Um equipamento foi selecionado mais de uma vez. Confira a seleção e tente novamente."
            "equipment_client_mismatch" ->
                "Um dos equipamentos selecionados não pertence a este cliente. Atualize a lista e tente novamente."
            "equipment_not_linked" ->
                "Um dos equipamentos selecionados não está vinculado a este lançamento. Atualize a lista e tente novamente."
            "contract_client_mismatch" ->
                "Este lançamento não pode ser movido para um contrato de outro cliente. Escolha um contrato do mesmo cliente."
            "charge_treatment_required" ->
                "Selecione se o atendimento está incluído na mensalidade ou é extra."
            "charge_treatment_not_supported" ->
                "O tratamento da cobrança só se aplica a contratos de mensalidade fixa."
            "invalid_request" -> "Confira os campos informados e tente novamente."
            "not_found", "contract_not_found" ->
                "O registro não foi encontrado. Atualize a lista e tente novamente."
            else -> serverMessage?.takeIf { it.isNotBlank() } ?: AuthErrorMessages.forCode(code)
        }

    /**
     * The preview's reading of a refusal (the web's `previewProblem`): only a
     * charged visit is actually blocked by a missing vigência — the others
     * save at R$ 0,00 — so the block is named only where it applies.
     */
    fun forPreview(code: String?, serverMessage: String?, detail: String?, attendance: String): String {
        val base = forError(code, serverMessage, detail)
        return if (code == "missing_rate_schedule" && attendance == "BILLED") {
            "$base O lançamento não será salvo enquanto a data não tiver vigência."
        } else {
            base
        }
    }

    /** The save's reading of a refusal: nothing was persisted, and the text says so. */
    fun forSave(code: String?, serverMessage: String?, detail: String?): String {
        val base = forError(code, serverMessage, detail)
        return if (code == "missing_rate_schedule") "O lançamento não foi salvo. $base" else base
    }
}

/** An entries API refusal with the server's own texts kept, for the catalogue above. */
class EntryApiException(
    val httpStatus: Int,
    val code: String?,
    val serverMessage: String?,
    val detail: String?,
) : Exception("HTTP $httpStatus ${code ?: ""}".trim()) {

    val userMessage: String get() = EntryErrorMessages.forError(code, serverMessage, detail)
}
