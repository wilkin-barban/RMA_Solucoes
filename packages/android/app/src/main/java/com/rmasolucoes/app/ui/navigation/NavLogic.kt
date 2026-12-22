package com.rmasolucoes.app.ui.navigation

/**
 * Pure navigation rules of the signed-in shell (organization
 * remediation, 21/12/2026), kept apart from the NavHost so the JVM
 * tests can pin them: which routes belong to the «Mais» family — the
 * bottom tab reads selected on every one of them and re-tapping the
 * tab pops the family back to its root — and how a route pattern is
 * reduced to the base route that decides the family.
 */
object NavLogic {

    /** The base routes reached from «Mais», its own root included. */
    val MAIS_FAMILY_BASE_ROUTES: Set<String> = setOf(
        "mais",
        "conta",
        "clientes",
        "historico",
        "lixeira",
        "feriados",
        // The pre-remediation name of the Feriados route: its redirect
        // destination is family too, so the tab never flickers.
        "parametros",
    )

    /**
     * The base of a route pattern or of a concrete route: everything
     * before the first argument segment or query («clientes/{clientId}»
     * and «lancamentos?contractId=…» reduce to «clientes»/«lancamentos»).
     */
    fun baseRoute(route: String?): String? =
        route?.substringBefore('/')?.substringBefore('?')?.takeIf { it.isNotBlank() }

    /** True when [route] (pattern or concrete) belongs to the «Mais» family. */
    fun isMaisFamily(route: String?): Boolean =
        baseRoute(route) in MAIS_FAMILY_BASE_ROUTES

    /** True when the bottom tab of [destinationRoute] reads selected on [currentRoute]. */
    fun isTopSelected(destinationRoute: String, currentRoute: String?): Boolean =
        when (destinationRoute) {
            "mais" -> isMaisFamily(currentRoute)
            // The wizards open from the Dashboard's create button, so
            // «Início» stays the selected tab while one is open.
            "inicio" -> baseRoute(currentRoute) == "inicio" || baseRoute(currentRoute) == "assistente"
            else -> baseRoute(currentRoute) == destinationRoute
        }
}
