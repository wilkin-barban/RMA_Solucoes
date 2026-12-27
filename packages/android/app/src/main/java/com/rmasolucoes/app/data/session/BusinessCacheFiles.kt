package com.rmasolucoes.app.data.session

import java.io.File

/**
 * The business files the screens drop under `cacheDir` so the system
 * viewers can open them (audit M-A1, residual R-Android-1): the closing
 * PDFs under `fechamentos/` and the downloaded visit attachments under
 * `anexos/` carry the session's client data — names, month totals, work
 * photos — in the clear, and the DataStore purge of [SessionCleanup] did
 * not reach them, so they outlived the sign-out that emptied everything
 * else. Leftover camera captures (`captura-*.jpg` at the cache root) are
 * the same kind of file: [com.rmasolucoes.app.feature.parts.CameraCapture]
 * deletes its capture on accept and on cancel, so one only remains when
 * the review was interrupted mid-way.
 *
 * NOT business data, left alone on purpose: `guia/` holds the public
 * first-steps guide PDF — the same document for every operator, served
 * openly from Suporte — and the library caches (image and HTTP) hold no
 * session content of their own.
 */
interface BusinessCacheFiles {

    /** Deletes every business file the UI cached for the system viewers. */
    fun purge()

    /** For tests and for call sites that do not own the cache. */
    object None : BusinessCacheFiles {
        override fun purge() = Unit
    }
}

/** App-private storage: the directories the screens write under `cacheDir`. */
class LocalBusinessCacheFiles(private val cacheDir: File) : BusinessCacheFiles {

    override fun purge() {
        BUSINESS_DIRECTORIES.forEach { name -> File(cacheDir, name).deleteRecursively() }
        cacheDir.listFiles { file -> file.isFile && CAPTURE_NAME.matches(file.name) }
            ?.forEach { file -> file.delete() }
    }

    companion object {
        /** The `cacheDir` subdirectories that hold session business data. */
        val BUSINESS_DIRECTORIES = listOf("anexos", "fechamentos")

        private val CAPTURE_NAME = Regex("""captura-\d+\.jpg""")
    }
}
