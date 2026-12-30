package com.rmasolucoes.app.data.parts

/** Session-end hook for the in-memory photo upload queue. */
interface PhotoQueueSessionCleaner {
    suspend fun onSessionEnded()
}
