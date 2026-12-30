package com.rmasolucoes.app.core.security

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RecoveryCodeClipboardTest {

    @Test
    fun `the sensitive clipboard flag is only requested from Android 13`() {
        assertFalse(RecoveryCodeClipboardLogic.isSensitive(32))
        assertTrue(RecoveryCodeClipboardLogic.isSensitive(33))
        assertTrue(RecoveryCodeClipboardLogic.isSensitive(34))
    }

    @Test
    fun `clearing only touches the recovery-codes clip owned by this app`() {
        assertTrue(RecoveryCodeClipboardLogic.shouldClear(RecoveryCodeClipboardLogic.LABEL))
        assertFalse(RecoveryCodeClipboardLogic.shouldClear("outro texto copiado"))
        assertFalse(RecoveryCodeClipboardLogic.shouldClear(null))
    }

    @Test
    fun `the clipboard expires after a bounded timeout`() {
        assertEquals(60_000L, RecoveryCodeClipboardLogic.CLEAR_TIMEOUT_MS)
        assertEquals("Códigos de recuperação", RecoveryCodeClipboardLogic.LABEL)
    }
}
