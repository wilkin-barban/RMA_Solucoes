package com.rmasolucoes.app.data.entries

/** Session-end hook for the in-memory amounts seeded by Lançamentos writes. */
interface EntriesSessionCleaner {
    suspend fun onSessionEnded()
}
