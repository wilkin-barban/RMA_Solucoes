package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.util.Base64

/**
 * Reads the `exp` claim of a JWT without verifying it. Verification is the
 * server's job; the app only needs to know when to rotate the refresh token
 * before a request fails. A token whose expiry cannot be read is treated as
 * already expired, so the app refreshes instead of trusting it.
 */
object JwtExpiry {

    private val json = Json { ignoreUnknownKeys = true }

    fun epochSeconds(jwt: String): Long {
        val payload = jwt.split('.').getOrNull(1) ?: return 0L
        return runCatching {
            val decoded = String(Base64.getUrlDecoder().decode(pad(payload)), Charsets.UTF_8)
            json.parseToJsonElement(decoded).jsonObject["exp"]?.jsonPrimitive?.content?.toLong() ?: 0L
        }.getOrDefault(0L)
    }

    private fun pad(segment: String): String =
        segment + "=".repeat((4 - segment.length % 4) % 4)
}
