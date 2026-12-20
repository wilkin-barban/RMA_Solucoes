package com.rmasolucoes.app.data.clients

import com.rmasolucoes.app.core.network.ClientDto
import java.text.Normalizer

/**
 * The pure rules of the Clientes form (Fase 2, increment 1), mirroring the
 * server's own definitions in `packages/backend/src/routes/resources.js`
 * and the web panel's behaviour, so the operator gets the same answer in
 * the field, instantly, that the server would give on save. The server
 * stays the authority: its 409s and validations are still handled in full.
 */
object ClientFormLogic {

    /** A re-masked field value and the cursor position that belongs to it. */
    data class MaskedText(val text: String, val cursor: Int)

    /** The server's normalization: punctuation and spaces out, uppercase. */
    fun normalizeCnpj(raw: String): String =
        raw.uppercase().filter { it.isLetterOrDigit() }

    /**
     * The alphanumeric CNPJ validation (IN RFB 2.229/2024), a faithful port
     * of the server's `validCnpj`: the first 12 positions accept digits and
     * uppercase letters, the two check digits are numeric and computed with
     * each position valued at its ASCII code minus 48 ('0'=0 … '9'=9,
     * 'A'=17 … 'Z'=42). Repeated series (000…, AAA…) are never a real CNPJ.
     */
    fun isValidCnpj(raw: String): Boolean {
        val text = raw.trim().uppercase()
        if (text.isEmpty()) return false
        if (text.any { it !in ALLOWED_CHARS }) return false
        val positions = normalizeCnpj(text)
        if (positions.length != 14) return false
        if (!positions.substring(12).all { it.isDigit() }) return false
        if (positions.substring(0, 12).all { it == positions[0] }) return false
        return checkDigit(positions, 12) == positions[12].digitToInt() &&
            checkDigit(positions, 13) == positions[13].digitToInt()
    }

    private fun checkDigit(positions: String, length: Int): Int {
        var weight = length - 7
        var sum = 0
        for (i in 0 until length) {
            sum += (positions[i].code - 48) * weight
            weight--
            if (weight < 2) weight = 9
        }
        val remainder = sum % 11
        return if (remainder < 2) 0 else 11 - remainder
    }

    /** «12345678000195» in full mask: «12.345.678/0001-95». Other lengths pass through. */
    fun formatCnpj(raw: String): String {
        val positions = normalizeCnpj(raw)
        if (positions.length != 14) return raw
        return maskPositions(positions)
    }

    /**
     * Progressive CNPJ masking that owns its cursor (the audit H-04 rule,
     * applied to an alphanumeric mask): the cursor is derived from how many
     * significant characters stood before it in the operator's own text, so
     * a separator appearing can never push it behind the last character and
     * permute the next ones.
     */
    fun maskCnpjWithCursor(rawText: String, rawCursor: Int): MaskedText {
        val clampedCursor = rawCursor.coerceIn(0, rawText.length)
        val significantBeforeCursor = rawText.take(clampedCursor).count { it.isLetterOrDigit() }
        val positions = normalizeCnpj(rawText).take(14)
        val formatted = maskPositions(positions)
        var remaining = significantBeforeCursor.coerceAtMost(positions.length)
        var position = 0
        while (position < formatted.length && remaining > 0) {
            if (formatted[position].isLetterOrDigit()) remaining--
            position++
        }
        return MaskedText(formatted, position)
    }

    private fun maskPositions(positions: String): String = buildString {
        positions.forEachIndexed { index, char ->
            when (index) {
                2, 5 -> append('.')
                8 -> append('/')
                12 -> append('-')
            }
            append(char)
        }
    }

    /**
     * The web list's search: accent-insensitive, by name or by CNPJ
     * (punctuation in the query does not matter).
     */
    fun filterClients(clients: List<ClientDto>, query: String): List<ClientDto> {
        val needle = normalizeForSearch(query).trim()
        if (needle.isEmpty()) return clients
        val cnpjNeedle = normalizeCnpj(query)
        return clients.filter { client ->
            normalizeForSearch(client.name).contains(needle) ||
                (cnpjNeedle.isNotEmpty() &&
                    client.cnpj?.let { normalizeCnpj(it).contains(cnpjNeedle) } == true)
        }
    }

    /** Lowercase, accents stripped («São» and «sao» find each other). */
    fun normalizeForSearch(text: String): String =
        Normalizer.normalize(text, Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .lowercase()

    private const val ALLOWED_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ./ -"
}
