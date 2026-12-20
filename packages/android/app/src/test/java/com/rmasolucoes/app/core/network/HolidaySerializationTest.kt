package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Feriados wire models (Fase 2, increment 5) against the real backend
 * contract of `packages/backend/src/routes/resources.js`: the list row
 * (`mapHoliday`), the create upsert body, the version-guarded edit and
 * the enabled toggle.
 */
class HolidaySerializationTest {

    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

    @Test
    fun `parses a real holiday row`() {
        val row = json.decodeFromString<HolidayDto>(
            """{"date":"2027-01-01","name":"Confraternização Universal","scope":"national","enabled":true,"version":7}""",
        )
        assertEquals("2027-01-01", row.date)
        assertEquals("Confraternização Universal", row.name)
        assertEquals("national", row.scope)
        assertTrue(row.enabled)
        assertEquals(7, row.version)
    }

    @Test
    fun `parses a disabled municipal row`() {
        val row = json.decodeFromString<HolidayDto>(
            """{"date":"2027-05-27","name":"Corpus Christi","scope":"municipal","enabled":false,"version":3}""",
        )
        assertFalse(row.enabled)
        assertEquals("municipal", row.scope)
    }

    @Test
    fun `create body carries date name and scope`() {
        val body = json.encodeToString(
            HolidayCreateDto.serializer(),
            HolidayCreateDto(date = "2027-12-25", name = "Natal", scope = "national"),
        )
        assertTrue(body.contains(""""date":"2027-12-25""""))
        assertTrue(body.contains(""""name":"Natal""""))
        assertTrue(body.contains(""""scope":"national""""))
    }

    @Test
    fun `update body echoes the revision that was read`() {
        val body = json.encodeToString(
            HolidayUpdateDto.serializer(),
            HolidayUpdateDto(name = "Natal", scope = "state", version = 11),
        )
        assertTrue(body.contains(""""version":11"""))
        assertTrue(body.contains(""""scope":"state""""))
    }

    @Test
    fun `toggle body carries the flag and the revision`() {
        val body = json.encodeToString(
            HolidayEnabledDto.serializer(),
            HolidayEnabledDto(enabled = false, version = 4),
        )
        assertTrue(body.contains(""""enabled":false"""))
        assertTrue(body.contains(""""version":4"""))
    }
}
