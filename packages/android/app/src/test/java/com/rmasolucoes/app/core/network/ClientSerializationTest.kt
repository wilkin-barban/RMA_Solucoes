package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The wire shape of the Clientes writes (Fase 2, increment 1), with the
 * app's own Json configuration: an update that did not change the CNPJ
 * must omit it entirely — the server reads an omitted CNPJ as «keep the
 * stored one» — while a create always sends both fields. (The Fase 1,
 * increment 5 lesson: a value the client set is not proof of what left
 * the client; the serialized body is.)
 */
class ClientSerializationTest {

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    @Test
    fun `create sends name and cnpj`() {
        val body = json.encodeToString(ClientInputDto.serializer(), ClientInputDto("Padaria Aurora", "12345678000195"))
        assertTrue(body.contains("\"name\":\"Padaria Aurora\""))
        assertTrue(body.contains("\"cnpj\":\"12345678000195\""))
    }

    @Test
    fun `update without a cnpj change omits the field`() {
        val body = json.encodeToString(ClientUpdateDto.serializer(), ClientUpdateDto(name = "Padaria Aurora"))
        assertTrue(body.contains("\"name\":\"Padaria Aurora\""))
        assertFalse("an untouched CNPJ must not be sent", body.contains("cnpj"))
    }

    @Test
    fun `update with a new cnpj sends it`() {
        val body = json.encodeToString(
            ClientUpdateDto.serializer(),
            ClientUpdateDto(name = "Padaria Aurora", cnpj = "12ABC34501DE35"),
        )
        assertTrue(body.contains("\"cnpj\":\"12ABC34501DE35\""))
    }

    @Test
    fun `client dto reads the server shape`() {
        val client = json.decodeFromString<ClientDto>(
            """{"id":"c1","name":"Mercado Bom Dia","cnpj":"12345678000195"}""",
        )
        assertEquals("c1", client.id)
        assertEquals("12345678000195", client.cnpj)
        val without = json.decodeFromString<ClientDto>("""{"id":"c2","name":"Casa Croissant","cnpj":null}""")
        assertEquals(null, without.cnpj)
    }
}
