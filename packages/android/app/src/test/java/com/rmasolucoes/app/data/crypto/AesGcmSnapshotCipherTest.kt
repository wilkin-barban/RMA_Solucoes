package com.rmasolucoes.app.data.crypto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Fase 7: the at-rest cipher of the clients and closings caches, exercised
 * on the JVM with local keys — the production key provider answers from
 * the Android Keystore, which unit tests cannot reach.
 */
class AesGcmSnapshotCipherTest {

    private fun newKey(): SecretKey =
        KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

    // One stable key per test instance: the cipher asks its provider on
    // every call, exactly as the Keystore-backed provider behaves.
    private val sharedKey: SecretKey = newKey()
    private val stableCipher = AesGcmSnapshotCipher { sharedKey }

    @Test
    fun `round trip returns the original snapshot`() {
        val plain = """[{"id":"1","name":"Mercado Boa Praça","cnpj":"12.345.678/0001-90"}]"""
        val blob = stableCipher.encrypt(plain)
        assertEquals(plain, stableCipher.decrypt(blob))
    }

    @Test
    fun `blob carries the version prefix and hides the plaintext`() {
        val blob = stableCipher.encrypt("""{"name":"Padaria Aurora"}""")
        assertTrue(blob.startsWith(AesGcmSnapshotCipher.PREFIX))
        assertFalse(blob.contains("Padaria Aurora"))
    }

    @Test
    fun `the same plaintext encrypts differently each time`() {
        val plain = "snapshot"
        assertNotEquals(stableCipher.encrypt(plain), stableCipher.encrypt(plain))
    }

    @Test
    fun `a blob under another key does not decrypt`() {
        val other = AesGcmSnapshotCipher { newKey() }
        val blob = stableCipher.encrypt("snapshot")
        assertNull(other.decrypt(blob))
    }

    @Test
    fun `a tampered blob does not decrypt`() {
        val blob = stableCipher.encrypt("snapshot")
        val tampered = blob.dropLast(4) + "AAAA"
        assertNull(stableCipher.decrypt(tampered))
    }

    @Test
    fun `legacy cleartext does not decrypt`() {
        // A pre-Fase 7 snapshot: the raw JSON the old cache stored verbatim.
        val legacy = """[{"id":"1","name":"Mercado Boa Praça"}]"""
        assertNull(stableCipher.decrypt(legacy))
    }

    @Test
    fun `garbage does not decrypt`() {
        assertNull(stableCipher.decrypt(""))
        assertNull(stableCipher.decrypt("v1."))
        assertNull(stableCipher.decrypt("v1.not-base64!!!"))
        assertNull(stableCipher.decrypt("v2.something-else"))
    }
}
