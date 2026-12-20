package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Lixeira wire models against payloads shaped like the real server's —
 * including the audit events that carry null entityId/actor (auth events),
 * which must not break the whole audit read.
 */
class TrashSerializationTest {

    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun `audit payload with null entity id and actor decodes`() {
        val payload = """
            [
              {"id":"e1","entity":"client","entityId":"c1","action":"client.restored","actor":"Operador","createdAt":"2026-12-20T15:18:56.854Z"},
              {"id":"e2","entity":"auth","entityId":null,"action":"auth.login_failed","actor":null,"createdAt":"2026-12-20T14:52:20.539Z"}
            ]
        """.trimIndent()
        val events = json.decodeFromString<List<AuditEventDto>>(payload)
        assertEquals(2, events.size)
        assertEquals("c1", events[0].entityId)
        assertNull(events[1].entityId)
        assertNull(events[1].actor)
    }

    @Test
    fun `trash payload decodes with the restore-order flag`() {
        val payload = """
            {"clients":[{"id":"c1","name":"Mercado","deletedAt":"2026-12-20T14:26:35.586Z","deletedByName":"Operador"}],
             "contracts":[{"id":"k1","clientId":"c1","clientName":"Mercado","billingMode":"HOURLY_FROM_FIRST_VISIT","includedVisits":0,"retainerFeeCents":0,"deletedAt":"2026-12-20T14:26:35.697Z","deletedByName":"Operador","clientTrashed":true}]}
        """.trimIndent()
        val trash = json.decodeFromString<TrashDto>(payload)
        assertEquals(1, trash.clients.size)
        assertTrue(trash.contracts.single().clientTrashed)
    }
}
