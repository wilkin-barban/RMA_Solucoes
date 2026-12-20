package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/**
 * The Clientes layer's view of the server (Fase 2, increment 1), as an
 * interface for the same reason as the other gateways: the list and form
 * logic is unit-tested on the JVM with a fake, while production speaks
 * Retrofit against the real backend. Refusals arrive as [ClientApiException]
 * with the server's stable code and its own pt-BR `message`, because the
 * clients catalogue quotes those texts exactly like the web panel does —
 * above all the CNPJ conflict, which names the owning client.
 */
interface ClientsGateway {

    suspend fun clients(accessToken: String): List<ClientDto>

    suspend fun create(accessToken: String, input: ClientInputDto): ClientDto

    suspend fun update(accessToken: String, id: String, input: ClientUpdateDto): ClientDto

    /** Sends the client to the Lixeira (soft delete on the server). */
    suspend fun delete(accessToken: String, id: String)

    /**
     * The web wizard's early CNPJ question: returns normally when the number
     * is free (204) and throws [ClientApiException] with
     * `cnpj_already_used` when another client — active or in the Lixeira —
     * already owns it.
     */
    suspend fun checkCnpj(accessToken: String, cnpj: String)
}

class RetrofitClientsGateway(
    private val api: RmaApi,
    private val json: Json,
) : ClientsGateway {

    override suspend fun clients(accessToken: String): List<ClientDto> =
        call { api.clients(bearer(accessToken)) }

    override suspend fun create(accessToken: String, input: ClientInputDto): ClientDto =
        call { api.createClient(bearer(accessToken), input) }

    override suspend fun update(accessToken: String, id: String, input: ClientUpdateDto): ClientDto =
        call { api.updateClient(bearer(accessToken), id, input) }

    override suspend fun delete(accessToken: String, id: String) {
        call { api.deleteClient(bearer(accessToken), id) }
    }

    override suspend fun checkCnpj(accessToken: String, cnpj: String) {
        call { api.checkClientCnpj(bearer(accessToken), CnpjCheckDto(cnpj)) }
    }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.parse(json)
            throw ClientApiException(error.code(), body?.error, body?.message)
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.parse(json: Json): ApiErrorBody? =
        runCatching { json.decodeFromString<ApiErrorBody>(string()) }.getOrNull()
}
