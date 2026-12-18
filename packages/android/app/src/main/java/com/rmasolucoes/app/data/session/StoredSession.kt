package com.rmasolucoes.app.data.session

import kotlinx.serialization.Serializable

/**
 * Everything the app persists about the open session — and nothing else.
 * The password is never stored. The refresh token below only ever exists on
 * disk inside the encrypted blob written by [EncryptedSessionStore].
 */
@Serializable
data class StoredSession(
    val accessToken: String,
    val refreshToken: String,
    val accessExpiresAtEpochSec: Long,
    val userId: String,
    val userName: String,
    val userEmail: String,
    val mfaEnabled: Boolean,
    val sessionExpiresAt: String?,
)

/** Where the encrypted session lives. An interface so tests can fake it. */
interface SessionStore {
    suspend fun load(): StoredSession?
    suspend fun save(session: StoredSession)
    suspend fun clear()
    suspend fun hasSession(): Boolean
}
