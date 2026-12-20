package com.rmasolucoes.app.core.network

import kotlinx.serialization.json.Json
import okhttp3.ResponseBody
import retrofit2.HttpException
import java.io.IOException

/** A refusal from the contracts/vigências/equipamentos API: status, stable code, server's own pt-BR message. */
class ContractApiException(
    val httpStatus: Int,
    val code: String?,
    val serverMessage: String?,
) : Exception(serverMessage ?: code ?: "contract_api_$httpStatus") {

    val userMessage: String get() = ContractErrorMessages.forError(code, serverMessage)
}

/**
 * The Contratos layer's view of the server (Fase 2, increment 2), an
 * interface for the same reason as the other gateways: the management
 * logic is unit-tested on the JVM with a fake, while production speaks
 * Retrofit against the real backend. Refusals arrive as
 * [ContractApiException] with the server's stable code, because the
 * catalogue in [ContractErrorMessages] quotes the web panel's texts.
 *
 * Writes return no body: after every accepted write the caller re-reads
 * the affected list from the server (the create-vigência route answers
 * the shared schema's nested shape, not the flat list row).
 */
interface ContractsGateway {

    suspend fun contracts(accessToken: String, clientId: String): List<ContractDto>

    suspend fun createContract(accessToken: String, input: ContractInputDto)

    suspend fun updateContract(accessToken: String, contractId: String, input: ContractUpdateDto)

    suspend fun deleteContract(accessToken: String, contractId: String)

    suspend fun rates(accessToken: String, contractId: String): List<RateDto>

    suspend fun createRate(accessToken: String, contractId: String, input: RateInputDto)

    suspend fun updateRate(accessToken: String, contractId: String, rateId: String, input: RateUpdateDto)

    suspend fun deleteRate(accessToken: String, contractId: String, rateId: String)

    suspend fun equipments(accessToken: String, clientId: String): List<EquipmentListItemDto>

    suspend fun createEquipment(accessToken: String, input: EquipmentInputDto)

    suspend fun updateEquipment(accessToken: String, equipmentId: String, input: EquipmentInputDto)

    suspend fun deleteEquipment(accessToken: String, equipmentId: String)
}

class RetrofitContractsGateway(
    private val api: RmaApi,
    private val json: Json,
) : ContractsGateway {

    override suspend fun contracts(accessToken: String, clientId: String): List<ContractDto> =
        call { api.contractsForClient(bearer(accessToken), clientId) }

    override suspend fun createContract(accessToken: String, input: ContractInputDto) {
        call { api.createContract(bearer(accessToken), input) }
    }

    override suspend fun updateContract(accessToken: String, contractId: String, input: ContractUpdateDto) {
        call { api.updateContract(bearer(accessToken), contractId, input) }
    }

    override suspend fun deleteContract(accessToken: String, contractId: String) {
        call { api.deleteContract(bearer(accessToken), contractId) }
    }

    override suspend fun rates(accessToken: String, contractId: String): List<RateDto> =
        call { api.rates(bearer(accessToken), contractId) }

    override suspend fun createRate(accessToken: String, contractId: String, input: RateInputDto) {
        call { api.createRate(bearer(accessToken), contractId, input) }
    }

    override suspend fun updateRate(accessToken: String, contractId: String, rateId: String, input: RateUpdateDto) {
        call { api.updateRate(bearer(accessToken), contractId, rateId, input) }
    }

    override suspend fun deleteRate(accessToken: String, contractId: String, rateId: String) {
        call { api.deleteRate(bearer(accessToken), contractId, rateId) }
    }

    override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentListItemDto> =
        call { api.equipmentsWithUsage(bearer(accessToken), clientId) }

    override suspend fun createEquipment(accessToken: String, input: EquipmentInputDto) {
        call { api.createEquipment(bearer(accessToken), input) }
    }

    override suspend fun updateEquipment(accessToken: String, equipmentId: String, input: EquipmentInputDto) {
        call { api.updateEquipment(bearer(accessToken), equipmentId, input) }
    }

    override suspend fun deleteEquipment(accessToken: String, equipmentId: String) {
        call { api.deleteEquipment(bearer(accessToken), equipmentId) }
    }

    private fun bearer(accessToken: String): String = "Bearer $accessToken"

    private suspend fun <T> call(block: suspend () -> T): T {
        try {
            return block()
        } catch (error: HttpException) {
            val body = error.response()?.errorBody()?.parse(json)
            throw ContractApiException(error.code(), body?.error, body?.message)
        } catch (error: IOException) {
            throw NetworkException(error)
        }
    }

    private fun ResponseBody.parse(json: Json): ApiErrorBody? =
        runCatching { json.decodeFromString<ApiErrorBody>(string()) }.getOrNull()
}
