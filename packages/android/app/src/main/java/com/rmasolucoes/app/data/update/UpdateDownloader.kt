package com.rmasolucoes.app.data.update

import com.rmasolucoes.app.core.update.Sha256Hasher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.coroutineContext

/**
 * Streams the announced APK to disk, hashing as it goes (Fase 1,
 * increment 7). The file is written under a `.part` name and only the
 * caller renames it once [UpdateDownloadLogic.hashMatches] has passed:
 * a partial or unverified download is never installable, by construction.
 * Progress is reported in whole percents at most, so the UI never gets a
 * flood of updates for a multi-megabyte file.
 */
@Singleton
class UpdateDownloader @Inject constructor(
    private val client: OkHttpClient,
) {

    /**
     * Downloads [url] into [target] and returns the SHA-256 of the bytes
     * actually written. Throws [IOException] on any transfer problem —
     * HTTP error, broken stream, or fewer bytes than the response promised.
     */
    suspend fun download(
        url: String,
        target: File,
        onProgress: (downloadedBytes: Long, totalBytes: Long?) -> Unit,
    ): String = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(url).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IOException("download_http_${response.code}")
            }
            val body = response.body ?: throw IOException("download_empty_body")
            val total = body.contentLength().takeIf { it > 0 }
            target.parentFile?.mkdirs()
            val hasher = Sha256Hasher()
            var downloaded = 0L
            var lastReportedPercent = -1
            body.byteStream().use { input ->
                target.outputStream().use { output ->
                    val buffer = ByteArray(BUFFER_BYTES)
                    while (true) {
                        coroutineContext.ensureActive()
                        val read = input.read(buffer)
                        if (read < 0) break
                        output.write(buffer, 0, read)
                        hasher.update(buffer, 0, read)
                        downloaded += read
                        val percent = if (total != null) {
                            (downloaded * 100L / total).toInt()
                        } else {
                            -1
                        }
                        if (percent != lastReportedPercent) {
                            lastReportedPercent = percent
                            onProgress(downloaded, total)
                        }
                    }
                }
            }
            if (total != null && downloaded != total) {
                throw IOException("download_short_read")
            }
            hasher.hex()
        }
    }

    private companion object {
        const val BUFFER_BYTES = 64 * 1024
    }
}
