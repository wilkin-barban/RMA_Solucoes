package com.rmasolucoes.app.data.cache

import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Writes a downloaded PDF into the app cache on the IO dispatcher and reports
 * storage failures instead of letting them escape the composable.
 */
internal suspend fun writePdfCacheFile(
    dir: File,
    fileName: String,
    bytes: ByteArray,
    onFailure: (Exception) -> Unit,
): File? = try {
    withContext(Dispatchers.IO) {
        dir.mkdirs()
        File(dir, fileName).also { it.writeBytes(bytes) }
    }
} catch (error: CancellationException) {
    throw error
} catch (error: Exception) {
    Log.w("PdfCache", "Local PDF cache write failed", error)
    onFailure(error)
    null
}
