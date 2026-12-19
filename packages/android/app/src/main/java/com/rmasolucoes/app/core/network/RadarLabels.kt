package com.rmasolucoes.app.core.network

/**
 * The radar's pt-BR titles, with the same wording the web panel uses for the
 * same codes (`radarLabels` in the web's support-assistance module), so both
 * apps name a pendency identically. An unknown code still reads honestly
 * instead of leaking the raw code to the operator.
 */
object RadarLabels {

    private val LABELS = mapOf(
        "invoice_below_total" to "Corrigir fatura externa abaixo do total apurado",
        "review_sent" to "Conferir fechamento enviado",
        "rate_expiring" to "Revisar vigência de tarifas",
        "review_billed" to "Conferir crédito no banco",
        "complete_invoice" to "Conferir registro da fatura externa",
        "review_draft" to "Revisar rascunho",
    )

    const val FALLBACK: String = "Conferir pendência"

    fun label(code: String): String = LABELS[code] ?: FALLBACK

    /** The one radar code that is about blocked money, shown with emphasis. */
    fun isUrgent(code: String): Boolean = code == "invoice_below_total"
}
