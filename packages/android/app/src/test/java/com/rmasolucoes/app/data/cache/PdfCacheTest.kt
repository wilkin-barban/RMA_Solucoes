package com.rmasolucoes.app.data.cache

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException
import java.nio.file.Files

class PdfCacheTest {
    @Test
    fun writesThePdfIntoTheCacheDirectory() = runBlocking {
        val dir = Files.createTempDirectory("pdf-cache-test").toFile()
        try {
            val bytes = "%PDF-1.4 test".toByteArray()
            val file = writePdfCacheFile(dir, "fechamento-2026-12.pdf", bytes) { }
            assertNotNull(file)
            assertArrayEquals(bytes, file!!.readBytes())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun reportsAStorageFailureInsteadOfThrowing() = runBlocking {
        val root = Files.createTempDirectory("pdf-cache-test").toFile()
        try {
            val blocked = File(root, "blocked").apply { writeText("not a directory") }
            var failure: Exception? = null
            val file = writePdfCacheFile(blocked, "fechamento-2026-12.pdf", byteArrayOf(1)) {
                failure = it
            }
            assertNull(file)
            assertTrue(failure is IOException)
        } finally {
            root.deleteRecursively()
        }
    }
}
