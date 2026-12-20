package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The wire shape of the Contratos writes (Fase 2, increment 2), with
 * the app's own Json configuration. The Fase 1, increment 5 lesson
 * applies with force here: the fields that define the modality —
 * billingMode and contractType — have no defaults in the DTOs, so they
 * always leave the phone; a null monthlyFeeCents (not a fixed contract)
 * and a null effectiveTo (no «Válida até») are omitted, which is
 * exactly what those absences mean to the server.
 */
class ContractSerializationTest {

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    @Test
    fun `contract create always sends the modality fields`() {
        val body = json.encodeToString(
            ContractInputDto.serializer(),
            ContractInputDto(
                clientId = "c1",
                billingMode = "HOURLY_FROM_FIRST_VISIT",
                includedVisits = 0,
                retainerFeeCents = 0,
                contractType = "FIXED_MONTHLY",
                monthlyFeeCents = 195000,
                paymentTermDays = 30,
            ),
        )
        assertTrue(body.contains("\"billingMode\":\"HOURLY_FROM_FIRST_VISIT\""))
        assertTrue(body.contains("\"contractType\":\"FIXED_MONTHLY\""))
        assertTrue(body.contains("\"monthlyFeeCents\":195000"))
        assertTrue(body.contains("\"paymentTermDays\":30"))
    }

    @Test
    fun `a variable contract omits the monthly fee instead of sending a null`() {
        val body = json.encodeToString(
            ContractInputDto.serializer(),
            ContractInputDto(
                clientId = "c1",
                billingMode = "RETAINER_WITH_INCLUDED_VISITS",
                includedVisits = 4,
                retainerFeeCents = 125000,
                contractType = "VARIABLE",
                monthlyFeeCents = null,
                paymentTermDays = 30,
            ),
        )
        assertFalse(body.contains("monthlyFeeCents"))
        assertTrue(body.contains("\"includedVisits\":4"))
    }

    @Test
    fun `a rate without an end date omits effectiveTo`() {
        val body = json.encodeToString(
            RateInputDto.serializer(),
            RateInputDto(
                effectiveFrom = "2026-12-01",
                effectiveTo = null,
                normalStart = "08:00",
                normalEnd = "18:00",
                extraEnd = "22:00",
                normalRateCents = 20000,
                extraRateCents = 28600,
                specialRateCents = 33000,
                lunchMinutes = 60,
                dinnerMinutes = 60,
            ),
        )
        assertFalse(body.contains("effectiveTo"))
        assertTrue(body.contains("\"effectiveFrom\":\"2026-12-01\""))
    }

    @Test
    fun `a rate with an end date sends it`() {
        val body = json.encodeToString(
            RateInputDto.serializer(),
            RateInputDto(
                effectiveFrom = "2026-12-16",
                effectiveTo = "2026-12-31",
                normalStart = "08:00",
                normalEnd = "18:00",
                extraEnd = "22:00",
                normalRateCents = 21000,
                extraRateCents = 30000,
                specialRateCents = 35000,
                lunchMinutes = 45,
                dinnerMinutes = 30,
            ),
        )
        assertTrue(body.contains("\"effectiveTo\":\"2026-12-31\""))
    }

    @Test
    fun `the flat rate row and the contract row parse from the list answers`() {
        val rate = json.decodeFromString(
            RateDto.serializer(),
            """{"id":"r1","contractId":"k1","effectiveFrom":"2026-12-01","effectiveTo":null,""" +
                """"normalStart":"08:00","normalEnd":"18:00","extraEnd":"22:00",""" +
                """"normalRateCents":20000,"extraRateCents":28600,"specialRateCents":33000,""" +
                """"lunchMinutes":60,"dinnerMinutes":60}""",
        )
        assertEquals("2026-12-01", rate.effectiveFrom)
        assertEquals(null, rate.effectiveTo)
        val contract = json.decodeFromString(
            ContractDto.serializer(),
            """{"id":"k1","clientId":"c1","billingMode":"RETAINER_WITH_INCLUDED_VISITS",""" +
                """"includedVisits":4,"retainerFeeCents":125000,"contractType":"VARIABLE",""" +
                """"monthlyFeeCents":0,"paymentTermDays":45,"active":true,""" +
                """"createdAt":"2026-12-01T10:00:00.000Z"}""",
        )
        assertEquals(45, contract.paymentTermDays)
        assertEquals("2026-12-01T10:00:00.000Z", contract.createdAt)
    }

    @Test
    fun `the equipment list row parses with its usage`() {
        val item = json.decodeFromString(
            EquipmentListItemDto.serializer(),
            """{"id":"e1","clientId":"c1","name":"Forno","category":"fria",""" +
                """"usage":{"visits":3,"lastVisit":"2026-12-10","contractIds":["k1"]}}""",
        )
        assertEquals(3, item.usage?.visits)
        assertEquals("2026-12-10", item.usage?.lastVisit)
    }
}
