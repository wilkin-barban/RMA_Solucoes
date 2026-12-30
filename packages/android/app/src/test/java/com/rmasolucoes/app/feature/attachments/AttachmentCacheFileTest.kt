package com.rmasolucoes.app.feature.attachments

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertNotNull
import org.junit.Test
import java.io.File
import java.nio.file.Files

class AttachmentCacheFileTest {
    @Test
    fun acceptsPlainFileNamesInsideTheCacheDirectory() {
        val dir = Files.createTempDirectory("anexos-test").toFile()
        try {
            val file = attachmentCacheFile(dir, "anexo-123.jpg")
            assertNotNull(file)
            assertEquals(File(dir.canonicalFile, "anexo-123.jpg"), file)
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun rejectsTraversalSeparatorsAndAbsoluteNames() {
        val dir = Files.createTempDirectory("anexos-test").toFile()
        try {
            listOf("../escaped.jpg", "sub/evil.jpg", "sub\\evil.jpg", "/tmp/evil.jpg", "", ".", "..").forEach { name ->
                assertNull(name, attachmentCacheFile(dir, name))
            }
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun rejectsAnExistingSymlinkThatPointsOutsideTheCache() {
        val dir = Files.createTempDirectory("anexos-test").toFile()
        val outside = Files.createTempDirectory("anexos-outside").toFile()
        try {
            val target = File(outside, "target.jpg").apply { writeText("outside") }
            Files.createSymbolicLink(File(dir, "escape.jpg").toPath(), target.toPath())
            assertNull(attachmentCacheFile(dir, "escape.jpg"))
        } finally {
            dir.deleteRecursively()
            outside.deleteRecursively()
        }
    }
}
