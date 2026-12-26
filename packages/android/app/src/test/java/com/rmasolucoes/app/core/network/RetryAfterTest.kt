package com.rmasolucoes.app.core.network

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Audit M2, Android side: the 429 used to read as a generic «aguarde
 * alguns minutos» whatever the backend's limiter had actually imposed.
 * With `Retry-After` read and carried into the message, the operator
 * waits the real window — and without the header the generic sentence
 * stands, never a made-up number.
 */
class RetryAfterTest {

    @Test
    fun `delta seconds parse as-is`() {
        assertEquals(120L, parseRetryAfterSec("120"))
        assertEquals(45L, parseRetryAfterSec(" 45 "))
        assertEquals(0L, parseRetryAfterSec("0"))
        assertEquals(0L, parseRetryAfterSec("-10"))
    }

    @Test
    fun `absent or unreadable headers count as absent`() {
        assertNull(parseRetryAfterSec(null))
        assertNull(parseRetryAfterSec(""))
        assertNull(parseRetryAfterSec("soon"))
    }

    @Test
    fun `an HTTP-date reads against now`() {
        val nowMs = 1_700_000_000_000L
        val date = DateTimeFormatter.RFC_1123_DATE_TIME.format(
            Instant.ofEpochMilli(nowMs + 120_000).atZone(ZoneOffset.UTC),
        )
        assertEquals(120L, parseRetryAfterSec(date, nowEpochMs = nowMs))
        val past = DateTimeFormatter.RFC_1123_DATE_TIME.format(
            Instant.ofEpochMilli(nowMs - 5_000).atZone(ZoneOffset.UTC),
        )
        assertEquals(0L, parseRetryAfterSec(past, nowEpochMs = nowMs))
    }

    @Test
    fun `the rate-limit message states the real wait`() {
        assertEquals(
            "Muitas tentativas em pouco tempo. Aguarde 1 segundo e tente novamente.",
            AuthErrorMessages.forRateLimit(1),
        )
        assertEquals(
            "Muitas tentativas em pouco tempo. Aguarde 45 segundos e tente novamente.",
            AuthErrorMessages.forRateLimit(45),
        )
        assertEquals(
            "Muitas tentativas em pouco tempo. Aguarde 1 minuto e tente novamente.",
            AuthErrorMessages.forRateLimit(60),
        )
        assertEquals(
            "Muitas tentativas em pouco tempo. Aguarde 2 minutos e tente novamente.",
            AuthErrorMessages.forRateLimit(61),
        )
        assertEquals(
            "Muitas tentativas em pouco tempo. Aguarde 15 minutos e tente novamente.",
            AuthErrorMessages.forRateLimit(900),
        )
    }

    @Test
    fun `without a wait the rate-limit message stays generic`() {
        val generic = AuthErrorMessages.forCode("too_many_requests")
        assertEquals(generic, AuthErrorMessages.forRateLimit(null))
        assertEquals(generic, AuthErrorMessages.forRateLimit(0))
    }

    @Test
    fun `a 429 exception speaks the wait, other statuses ignore it`() {
        assertEquals(
            "Muitas tentativas em pouco tempo. Aguarde 5 minutos e tente novamente.",
            ApiException(429, "too_many_requests", retryAfterSec = 300).userMessage,
        )
        assertEquals(
            AuthErrorMessages.forCode("too_many_requests"),
            ApiException(429, "too_many_requests").userMessage,
        )
        assertEquals(
            AuthErrorMessages.SESSION_ENDED,
            ApiException(401, "unauthorized", retryAfterSec = 300).userMessage,
        )
    }
}
