package com.rmasolucoes.app.data.contracts

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ContractApiException
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.ContractsGateway
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * Contratos repository (Fase 2, increment 2): every call carries the
 * session's token to the gateway untouched, and a server refusal
 * propagates with its code — the repository never swallows, converts
 * or retries a structural 409.
 */
class ContractsRepositoryTest {

    private class FakeStore : SessionStore {
        var saved: StoredSession? = null
        override suspend fun load(): StoredSession? = saved
        override suspend fun save(session: StoredSession) { saved = session }
        override suspend fun clear() { saved = null }
        override suspend fun hasSession(): Boolean = saved != null
    }

    private class FakeAuthGateway : AuthGateway {
        override suspend fun login(email: String, password: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun loginMfa(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun loginRecovery(mfaToken: String, code: String, deviceName: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun refresh(refreshToken: String): AuthResponseDto =
            throw UnsupportedOperationException()
        override suspend fun logout(refreshToken: String) {}
        override suspend fun me(accessToken: String): MeDto =
            MeDto(id = "u1", name = "Ronaldo Mendes", email = "op@example.com", mfaEnabled = false)
    }

    private class FakeContractsGateway : ContractsGateway {
        var failure: Exception? = null
        val tokens = mutableListOf<String>()
        var createdContract: ContractInputDto? = null
        var updatedContract: Pair<String, ContractUpdateDto>? = null
        var deletedContractId: String? = null
        var createdRate: Pair<String, RateInputDto>? = null
        var deletedRate: Pair<String, String>? = null
        var createdEquipment: EquipmentInputDto? = null
        var deletedEquipmentId: String? = null

        private fun gate(token: String) {
            tokens += token
            failure?.let { throw it }
        }

        override suspend fun contracts(accessToken: String, clientId: String): List<ContractDto> {
            gate(accessToken)
            return listOf(
                ContractDto("k1", clientId, "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
            )
        }

        override suspend fun createContract(accessToken: String, input: ContractInputDto) {
            gate(accessToken); createdContract = input
        }

        override suspend fun updateContract(accessToken: String, contractId: String, input: ContractUpdateDto) {
            gate(accessToken); updatedContract = contractId to input
        }

        override suspend fun deleteContract(accessToken: String, contractId: String) {
            gate(accessToken); deletedContractId = contractId
        }

        override suspend fun rates(accessToken: String, contractId: String): List<RateDto> {
            gate(accessToken)
            if (contractId == "broken") throw ContractApiException(500, "boom", null)
            return listOf(
                RateDto(
                    "r1", contractId, "2026-12-01", null, "08:00", "18:00", "22:00",
                    20000, 28600, 33000,
                ),
            )
        }

        override suspend fun createRate(accessToken: String, contractId: String, input: RateInputDto) {
            gate(accessToken); createdRate = contractId to input
        }

        override suspend fun updateRate(accessToken: String, contractId: String, rateId: String, input: RateUpdateDto) {
            gate(accessToken)
        }

        override suspend fun deleteRate(accessToken: String, contractId: String, rateId: String) {
            gate(accessToken); deletedRate = contractId to rateId
        }

        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentListItemDto> {
            gate(accessToken)
            return listOf(EquipmentListItemDto("e1", clientId, "Forno", "fria"))
        }

        override suspend fun createEquipment(accessToken: String, input: EquipmentInputDto) {
            gate(accessToken); createdEquipment = input
        }

        override suspend fun updateEquipment(accessToken: String, equipmentId: String, input: EquipmentInputDto) {
            gate(accessToken)
        }

        override suspend fun deleteEquipment(accessToken: String, equipmentId: String) {
            gate(accessToken); deletedEquipmentId = equipmentId
        }
    }

    private fun sessionManager(): SessionManager {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        return SessionManager(FakeAuthGateway(), store, "Emulator")
    }

    @Test
    fun `reads and writes carry the session token to the gateway`() = runTest {
        val gateway = FakeContractsGateway()
        val repository = ContractsRepository(gateway, sessionManager())

        val contracts = repository.contracts("c1")
        assertEquals(1, contracts.size)
        repository.createContract(
            ContractInputDto("c1", "HOURLY_FROM_FIRST_VISIT", 0, 0, "VARIABLE", null, 30),
        )
        assertEquals("c1", gateway.createdContract?.clientId)
        repository.deleteContract("k1")
        assertEquals("k1", gateway.deletedContractId)
        repository.createRate(
            "k1",
            RateInputDto("2026-12-01", null, "08:00", "18:00", "22:00", 20000, 28600, 33000, 60, 60),
        )
        assertEquals("k1", gateway.createdRate?.first)
        repository.deleteRate("k1", "r1")
        assertEquals("k1" to "r1", gateway.deletedRate)
        repository.createEquipment(EquipmentInputDto("c1", "Forno", "fria"))
        assertEquals("Forno", gateway.createdEquipment?.name)
        repository.deleteEquipment("e1")
        assertEquals("e1", gateway.deletedEquipmentId)
        assertTrue(gateway.tokens.all { it == "access" })
    }

    @Test
    fun `a server refusal propagates with its code untouched`() = runTest {
        val gateway = FakeContractsGateway().apply {
            failure = ContractApiException(409, "overlapping_rate_schedule", "overlap")
        }
        val repository = ContractsRepository(gateway, sessionManager())
        try {
            repository.createRate(
                "k1",
                RateInputDto("2026-12-01", null, "08:00", "18:00", "22:00", 20000, 28600, 33000, 60, 60),
            )
            fail("the refusal must reach the caller")
        } catch (error: ContractApiException) {
            assertEquals(409, error.httpStatus)
            assertEquals("overlapping_rate_schedule", error.code)
        }
    }

    @Test
    fun `ratesByContract reads each contract and isolates a failure`() = runTest {
        val gateway = FakeContractsGateway()
        val repository = ContractsRepository(gateway, sessionManager())
        val byContract = repository.ratesByContract(listOf("k1", "broken"))
        assertEquals(1, byContract["k1"]?.size)
        assertEquals(emptyList<RateDto>(), byContract["broken"])
    }
}
