package com.rmasolucoes.app.core.network

/**
 * The Contratos/Vigências/Equipamentos refusal texts (Fase 2,
 * increment 2), mirroring the web panel's `parameterError` in
 * `packages/web/src/api.js` word for word, so the operator reads the
 * same explanation in both apps. The server's stable `error` code picks
 * the text; where the server sends its own `message`, that message is
 * kept visible in the alert's expandable detail — and for
 * `equipment_has_entries` on delete, the server's own sentence is the
 * explanation itself, exactly like the web does.
 *
 * The texts are deliberately actionable: they say what blocks the
 * action and what to do instead (restore the client first, register
 * another vigência before deleting the only one, reopen the month's
 * closing before touching its vigências…).
 */
object ContractErrorMessages {

    /** The web's closed-month sentence, with the attempted action filled in. */
    fun closedMonth(action: String): String =
        "O mês não está em rascunho. Reabra o fechamento para $action. " +
            "Nenhuma alteração foi realizada: o mês continua fechado."

    fun forError(code: String?, serverMessage: String?): String = when (code) {
        "contract_has_entries" ->
            "Não é possível excluir o contrato: existem lançamentos vinculados."
        "contract_has_closings" ->
            "Não é possível excluir o contrato: existem fechamentos ou eventos de fechamento vinculados."
        "contract_type_has_entries" ->
            "Não é possível alterar o tipo do contrato porque existem lançamentos vinculados. " +
                "Mantenha o tipo anterior ou crie outro contrato."
        "closed_month_immutable" -> closedMonth("alterar lançamentos ou vigências do mês")
        "duplicate_effective_from" ->
            "A vigência não foi salva porque já existe outra com esta data de início. " +
                "Escolha outra data ou edite a vigência existente."
        "overlapping_rate_schedule" ->
            "A vigência se sobrepõe a outra. Revise a data informada."
        "coverage_gap" ->
            "A vigência não foi alterada porque deixaria datas sem tarifa para cobrança. " +
                "Ajuste o período anterior ou a data final antes de continuar."
        "last_rate_schedule" ->
            "A vigência não foi excluída porque é a única vigência do contrato e pode ser " +
                "necessária para cobranças. Cadastre outra vigência antes de excluir."
        "equipment_has_entries" ->
            serverMessage?.takeIf { it.isNotBlank() }
                ?: "Este equipamento possui lançamentos vinculados e não pode ser excluído ou movido. " +
                    "O histórico das visitas precisa ser preservado."
        "equipment_name_duplicated" ->
            // The web panel shows the server sentence itself for this
            // refusal, inline on the name field; the fallback below is
            // that same sentence for when the server sends none.
            serverMessage?.takeIf { it.isNotBlank() }
                ?: "Já existe um equipamento com este nome neste cliente. " +
                    "Equipamentos com o mesmo nome confundem a escolha da máquina nos lançamentos; " +
                    "escolha um nome diferente."
        "client_trashed" ->
            "O contrato não foi restaurado porque seu cliente está na lixeira. " +
                "Restaure o cliente primeiro e tente novamente."
        "invalid_request" ->
            "Dados inválidos. Verifique as informações preenchidas."
        "not_found" ->
            "O registro não foi encontrado. Ele pode ter sido removido em outra sessão; " +
                "atualize a lista e tente novamente."
        else -> serverMessage?.takeIf { it.isNotBlank() }
            ?: "O servidor recusou a operação. Tente novamente."
    }

    /** Save-side explanation when the network itself is the problem. */
    const val OFFLINE_SAVE: String =
        "Sem conexão com o servidor. Nada foi salvo; verifique a internet e tente novamente."
}
