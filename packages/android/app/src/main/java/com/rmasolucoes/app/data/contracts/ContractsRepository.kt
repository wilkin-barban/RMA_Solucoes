package com.rmasolucoes.app.data.contracts

import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.ContractsGateway
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.data.session.SessionManager
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Contratos, Vigências e Equipamentos (Fase 2, increment 2): thin,
 * honest access to the management endpoints the web panel already
 * uses. There is no local cache of its own and no write queue: the
 * client list comes from [com.rmasolucoes.app.data.clients.ClientsRepository]
 * (which owns the decision-2A snapshot), reads here are live, and a
 * write without connection fails with the network message — nothing is
 * persisted locally, ever. The structural rules (overlap, chaining,
 * gaps, closed months) live only in the server; its refusals travel as
 * [com.rmasolucoes.app.core.network.ContractApiException] and are quoted
 * verbatim by the screen.
 *
 * After an accepted write the caller re-reads the affected lists and
 * refreshes the Dashboard snapshot, so every surface shows the server's
 * truth (the increment-1 coherence rule).
 */
@Singleton
class ContractsRepository @Inject constructor(
    private val gateway: ContractsGateway,
    private val sessionManager: SessionManager,
) {

    suspend fun contracts(clientId: String): List<ContractDto> =
        gateway.contracts(sessionManager.validAccessToken(), clientId)

    suspend fun createContract(input: ContractInputDto) {
        gateway.createContract(sessionManager.validAccessToken(), input)
    }

    suspend fun updateContract(contractId: String, input: ContractUpdateDto) {
        gateway.updateContract(sessionManager.validAccessToken(), contractId, input)
    }

    suspend fun deleteContract(contractId: String) {
        gateway.deleteContract(sessionManager.validAccessToken(), contractId)
    }

    suspend fun rates(contractId: String): List<RateDto> =
        gateway.rates(sessionManager.validAccessToken(), contractId)

    /** The vigências of several contracts at once (for the list labels); failures read as empty. */
    suspend fun ratesByContract(contractIds: List<String>): Map<String, List<RateDto>> =
        contractIds.associateWith { contractId ->
            runCatching { rates(contractId) }.getOrDefault(emptyList())
        }

    suspend fun createRate(contractId: String, input: RateInputDto) {
        gateway.createRate(sessionManager.validAccessToken(), contractId, input)
    }

    suspend fun updateRate(contractId: String, rateId: String, input: RateUpdateDto) {
        gateway.updateRate(sessionManager.validAccessToken(), contractId, rateId, input)
    }

    suspend fun deleteRate(contractId: String, rateId: String) {
        gateway.deleteRate(sessionManager.validAccessToken(), contractId, rateId)
    }

    suspend fun equipments(clientId: String): List<EquipmentListItemDto> =
        gateway.equipments(sessionManager.validAccessToken(), clientId)

    suspend fun createEquipment(input: EquipmentInputDto) {
        gateway.createEquipment(sessionManager.validAccessToken(), input)
    }

    suspend fun updateEquipment(equipmentId: String, input: EquipmentInputDto) {
        gateway.updateEquipment(sessionManager.validAccessToken(), equipmentId, input)
    }

    suspend fun deleteEquipment(equipmentId: String) {
        gateway.deleteEquipment(sessionManager.validAccessToken(), equipmentId)
    }
}
