package com.rmasolucoes.app.data.session

import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Residual R-Android-1 of the 1.2.7 re-verification: after «Sair da
 * conta» the DataStores were empty but the last downloaded attachment
 * photo and the last closing PDF were still sitting in `cacheDir`. The
 * purge has to take the business directories (`anexos/`, `fechamentos/`)
 * and any interrupted camera capture, and nothing else: the public guide
 * PDF and unrelated files are not session data.
 */
class BusinessCacheFilesTest {

    private fun cacheDirWithBusinessFiles(): File {
        val root = Files.createTempDirectory("cache-purge").toFile()
        File(root, "anexos").apply { mkdirs() }
            .resolve("foto-visita.jpg").writeBytes(ByteArray(121_255))
        File(root, "fechamentos").apply { mkdirs() }
            .resolve("fechamento-2026-12.pdf").writeBytes(ByteArray(55_028))
        File(root, "guia").apply { mkdirs() }
            .resolve("central-noturna-guia-primeiros-passos.pdf").writeBytes(ByteArray(10))
        File(root, "captura-1735689600000.jpg").writeBytes(ByteArray(10))
        File(root, "unrelated.bin").writeBytes(ByteArray(10))
        return root
    }

    @Test
    fun `purge removes the business directories and the leftover captures`() {
        val root = cacheDirWithBusinessFiles()

        LocalBusinessCacheFiles(root).purge()

        assertFalse(File(root, "anexos").exists())
        assertFalse(File(root, "fechamentos").exists())
        assertFalse(File(root, "captura-1735689600000.jpg").exists())
    }

    @Test
    fun `purge leaves the public guide and unrelated files alone`() {
        val root = cacheDirWithBusinessFiles()

        LocalBusinessCacheFiles(root).purge()

        assertTrue(File(root, "guia/central-noturna-guia-primeiros-passos.pdf").exists())
        assertTrue(File(root, "unrelated.bin").exists())
    }

    @Test
    fun `purge on an empty cache is a no-op`() {
        val root = Files.createTempDirectory("cache-empty").toFile()

        LocalBusinessCacheFiles(root).purge()

        assertTrue(root.listFiles()?.isEmpty() ?: true)
    }
}
