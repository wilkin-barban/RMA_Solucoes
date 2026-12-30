package com.rmasolucoes.app.data.cache

import android.util.Log
import kotlinx.coroutines.CancellationException

/**
 * Best-effort local cache write: a disk/Keystore/DataStore failure must never
 * turn a valid server response into an error, while cancellation still wins.
 */
internal suspend fun saveCacheBestEffort(tag: String, block: suspend () -> Unit) {
    try {
        block()
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        Log.w(tag, "Local cache write failed", error)
    }
}
