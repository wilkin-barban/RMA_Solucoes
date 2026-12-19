package com.rmasolucoes.app.core.update

/**
 * Release notes as the operator must read them (audit H-06).
 *
 * The announcement's notes can arrive with HTML entities in the text — the
 * publishing flow escapes line breaks as `&#10;` — and rendering them raw
 * shows the entity instead of the break. Decoding happens once, where the
 * offer is built, so every surface (Dashboard card, notice centre, Minha
 * Conta) shows the same readable text: real line breaks and the plain
 * characters the author wrote.
 */
object ReleaseNotesText {

    private val NUMERIC_ENTITY = Regex("&#(\\d{1,5});")
    private val HEX_ENTITY = Regex("&#x([0-9a-fA-F]{1,5});")

    fun decode(raw: String?): String? {
        if (raw == null) return null
        var text = raw
        text = NUMERIC_ENTITY.replace(text) { match ->
            match.groupValues[1].toIntOrNull()
                ?.takeIf { it in 9..0x10FFFF && it !in 0xD800..0xDFFF }
                ?.let { String(Character.toChars(it)) }
                ?: match.value
        }
        text = HEX_ENTITY.replace(text) { match ->
            match.groupValues[1].toIntOrNull(16)
                ?.takeIf { it in 9..0x10FFFF && it !in 0xD800..0xDFFF }
                ?.let { String(Character.toChars(it)) }
                ?: match.value
        }
        return text
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&apos;", "'")
            .replace("&#39;", "'")
            .replace("&nbsp;", " ")
            // Ampersand last, so an escaped entity the author meant
            // literally («&amp;#10;») is not decoded twice.
            .replace("&amp;", "&")
    }
}
