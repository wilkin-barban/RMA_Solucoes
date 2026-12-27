package com.rmasolucoes.app.core.network

/**
 * How Contratos/Vigências/Equipamentos refusals are presented (Fase 2,
 * increment 2), following the house pattern of the other modules: a
 * short title, an actionable body ([ContractErrorMessages], the web's
 * own sentences) and the server's raw message kept in the expandable
 * detail. The alert itself is the single [AppAlertCard]; nothing else
 * in the screen repeats the explanation.
 */
object ContractAlerts {

    /** A refused write (create/update/delete) on contracts, vigências or equipamentos. */
    fun alert(code: String?, serverMessage: String?): AlertContent = AlertContent(
        title = titleFor(code),
        body = ContractErrorMessages.forError(code, serverMessage),
        detail = serverMessage?.takeIf {
            it.isNotBlank() && it != ContractErrorMessages.forError(code, serverMessage)
        },
    )

    private fun titleFor(code: String?): String = when (code) {
        "contract_has_entries", "contract_has_closings" -> "O contrato não foi para a lixeira"
        "contract_type_has_entries" -> "O tipo do contrato não mudou"
        "duplicate_effective_from", "overlapping_rate_schedule" -> "A vigência não foi salva"
        "coverage_gap" -> "A vigência não foi alterada"
        "last_rate_schedule" -> "A vigência não foi excluída"
        "closed_month_immutable" -> "Mês fechado"
        "equipment_has_entries" -> "O equipamento não foi alterado"
        "equipment_name_duplicated" -> "O equipamento não foi salvo"
        "client_trashed" -> "O cliente está na lixeira"
        "invalid_request" -> "Confira os dados"
        "not_found" -> "Registro não encontrado"
        else -> "Não foi possível concluir"
    }

    /** A refused save while offline: nothing was written, say so plainly. */
    fun offline(): AlertContent = AlertContent(
        title = "Sem conexão",
        body = ContractErrorMessages.OFFLINE_SAVE,
        detail = null,
    )
}
