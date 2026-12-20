package com.rmasolucoes.app.core.network

import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The guide download catalogue (Fase 2, increment 6): the endpoint's
 * own codes — its per-user rate limit and the unavailable guide — in
 * the operator's words.
 */
class GuideErrorMessagesTest {

    @Test
    fun `rate limit asks to wait`() {
        assertTrue(GuideErrorMessages.forError("support_limit").contains("Aguarde"))
    }

    @Test
    fun `unavailable guide says to try later`() {
        assertTrue(GuideErrorMessages.forError("guide_unavailable").contains("mais tarde"))
    }

    @Test
    fun `the exception exposes the catalogue sentence`() {
        val error = GuideApiException(429, "support_limit", null)
        assertTrue(error.userMessage.contains("Aguarde"))
    }
}
