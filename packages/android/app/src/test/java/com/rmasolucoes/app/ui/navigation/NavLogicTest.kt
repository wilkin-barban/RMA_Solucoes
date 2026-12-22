package com.rmasolucoes.app.ui.navigation

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The «Mais» family rules (organization remediation, 21/12/2026): the
 * tab reads selected on every family route — the client detail
 * included — and the wizards keep «Início» selected.
 */
class NavLogicTest {

    @Test
    fun `base route strips arguments and query`() {
        assertEquals("clientes", NavLogic.baseRoute("clientes/{clientId}"))
        assertEquals("lancamentos", NavLogic.baseRoute("lancamentos?contractId={contractId}&month={month}"))
        assertEquals("mais", NavLogic.baseRoute("mais"))
        assertEquals("assistente", NavLogic.baseRoute("assistente/cliente"))
        assertNull(NavLogic.baseRoute(null))
        assertNull(NavLogic.baseRoute(""))
    }

    @Test
    fun `mais family holds every route reached from Mais`() {
        listOf("mais", "conta", "clientes", "clientes/{clientId}", "historico", "lixeira", "feriados", "parametros")
            .forEach { route -> assertTrue("$route should be family", NavLogic.isMaisFamily(route)) }
    }

    @Test
    fun `mais family excludes the other tabs and their subroutes`() {
        listOf("inicio", "lancamentos", "lancamentos?contractId=x&month=2026-12", "fechamento", "avisos", "pecas/{entryId}", "assistente/cliente", null)
            .forEach { route -> assertFalse("$route should not be family", NavLogic.isMaisFamily(route)) }
    }

    @Test
    fun `mais tab is selected across the family only`() {
        assertTrue(NavLogic.isTopSelected("mais", "mais"))
        assertTrue(NavLogic.isTopSelected("mais", "clientes/{clientId}"))
        assertTrue(NavLogic.isTopSelected("mais", "conta"))
        assertTrue(NavLogic.isTopSelected("mais", "feriados"))
        assertFalse(NavLogic.isTopSelected("mais", "inicio"))
        assertFalse(NavLogic.isTopSelected("mais", "lancamentos?contractId=x"))
    }

    @Test
    fun `inicio tab stays selected while a wizard is open`() {
        assertTrue(NavLogic.isTopSelected("inicio", "inicio"))
        assertTrue(NavLogic.isTopSelected("inicio", "assistente/lancamento"))
        assertTrue(NavLogic.isTopSelected("inicio", "assistente/fechamento"))
        assertFalse(NavLogic.isTopSelected("inicio", "mais"))
    }

    @Test
    fun `other tabs select on their own base route`() {
        assertTrue(NavLogic.isTopSelected("lancamentos", "lancamentos?contractId=x&month=2026-12"))
        assertTrue(NavLogic.isTopSelected("fechamento", "fechamento?contractId=x"))
        assertFalse(NavLogic.isTopSelected("lancamentos", "fechamento"))
        assertFalse(NavLogic.isTopSelected("fechamento", "clientes/{clientId}"))
    }
}
