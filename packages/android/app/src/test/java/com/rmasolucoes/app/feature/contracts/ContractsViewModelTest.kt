package com.rmasolucoes.app.feature.contracts

import androidx.compose.ui.text.input.TextFieldValue
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ClientInputDto
import com.rmasolucoes.app.core.network.ClientUpdateDto
import com.rmasolucoes.app.core.network.ClientsGateway
import com.rmasolucoes.app.core.network.ContractApiException
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.ContractsGateway
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.data.clients.ClientsCacheStore
import com.rmasolucoes.app.data.clients.ClientsRepository
import com.rmasolucoes.app.data.contracts.ContractFormLogic
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.dashboard.DashboardCacheStore
import com.rmasolucoes.app.data.dashboard.DashboardData
import com.rmasolucoes.app.data.dashboard.DashboardRepository
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.time.LocalDate
import java.util.TimeZone
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

/**
 * The Contratos screen's behaviour (Fase 2, increment 2): the assistant
 * shapes what reaches the gateway (a fixed contract leaves as the
 * hourly shape with its mensalidade), a local validation failure never
 * reaches the server, and a structural 409 lands as the house alert
 * with the web's sentence while the form stays open.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ContractsViewModelTest {

    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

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

    private class FakeClientsGateway : ClientsGateway {
        var serverClients: List<ClientDto> = listOf(
            ClientDto("c1", "Mercado Bom Dia", "12345678000195"),
            ClientDto("c2", "Padaria Aurora", null),
        )
        override suspend fun clients(accessToken: String): List<ClientDto> = serverClients
        override suspend fun create(accessToken: String, input: ClientInputDto): ClientDto =
            throw UnsupportedOperationException()
        override suspend fun update(accessToken: String, id: String, input: ClientUpdateDto): ClientDto {
            val updated = ClientDto(id, input.name, input.cnpj)
            serverClients = serverClients.map { if (it.id == id) updated else it }
            return updated
        }
        override suspend fun delete(accessToken: String, id: String) {
            serverClients = serverClients.filterNot { it.id == id }
        }
        override suspend fun checkCnpj(accessToken: String, cnpj: String) {}
    }

    private class FakeClientsCache : ClientsCacheStore {
        override suspend fun save(clients: List<ClientDto>, savedAtEpochMs: Long) {}
        override suspend fun load(): Pair<List<ClientDto>, Long>? = null
        override suspend fun clear() {}
    }

    private class FakeDashboardGateway : DashboardGateway {
        override suspend fun contracts(accessToken: String): List<ContractDto> = emptyList()
        override suspend fun clients(accessToken: String): List<ClientDto> = emptyList()
        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto =
            throw UnsupportedOperationException()
        override suspend fun radar(accessToken: String): RadarDto = RadarDto(items = emptyList(), total = 0)
        override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto = InboxPageDto()
        override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
            InboxItemDto(id = id, kind = "k", level = "info", title = "t", message = "m", createdAt = "2026-12-19T00:00:00Z")
        override suspend fun markAllInboxRead(accessToken: String) {}
        override suspend fun latestRelease(): LatestReleaseDto = LatestReleaseDto()
    }

    private class FakeDashboardCache : DashboardCacheStore {
        override suspend fun save(data: DashboardData, savedAtEpochMs: Long) {}
        override suspend fun load(): Pair<DashboardData, Long>? = null
        override suspend fun clear() {}
    }

    private class FakeContractsGateway : ContractsGateway {
        var failure: Exception? = null
        var createdContract: ContractInputDto? = null
        var createdRate: Pair<String, RateInputDto>? = null
        var serverContracts: List<ContractDto> = listOf(
            ContractDto("k1", "c1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"),
        )
        var serverRates: List<RateDto> = listOf(
            RateDto("r1", "k1", "2026-12-01", null, "08:00", "18:00", "22:00", 20000, 28600, 33000),
        )
        val rateGates = mutableMapOf<String, kotlinx.coroutines.CompletableDeferred<Unit>>()
        val ratesByContract = mutableMapOf<String, List<RateDto>>()
        val rateFailures = mutableMapOf<String, Exception>()
        var rateCalls: List<String> = emptyList()

        override suspend fun contracts(accessToken: String, clientId: String): List<ContractDto> =
            serverContracts.filter { it.clientId == clientId }

        override suspend fun createContract(accessToken: String, input: ContractInputDto) {
            failure?.let { throw it }
            createdContract = input
        }

        override suspend fun updateContract(accessToken: String, contractId: String, input: ContractUpdateDto) {
            failure?.let { throw it }
        }

        override suspend fun deleteContract(accessToken: String, contractId: String) {
            failure?.let { throw it }
        }

        override suspend fun rates(accessToken: String, contractId: String): List<RateDto> {
            rateCalls += contractId
            rateGates[contractId]?.await()
            rateFailures[contractId]?.let { throw it }
            return ratesByContract[contractId] ?: serverRates
        }

        override suspend fun createRate(accessToken: String, contractId: String, input: RateInputDto) {
            failure?.let { throw it }
            createdRate = contractId to input
        }

        override suspend fun updateRate(accessToken: String, contractId: String, rateId: String, input: RateUpdateDto) {
            failure?.let { throw it }
        }

        override suspend fun deleteRate(accessToken: String, contractId: String, rateId: String) {
            failure?.let { throw it }
        }

        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentListItemDto> =
            listOf(EquipmentListItemDto("e1", clientId, "Forno", "fria"))

        override suspend fun createEquipment(accessToken: String, input: EquipmentInputDto) {
            failure?.let { throw it }
        }

        override suspend fun updateEquipment(accessToken: String, equipmentId: String, input: EquipmentInputDto) {
            failure?.let { throw it }
        }

        override suspend fun deleteEquipment(accessToken: String, equipmentId: String) {
            failure?.let { throw it }
        }
    }

    private fun viewModel(gateway: FakeContractsGateway): ContractsViewModel {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        return ContractsViewModel(
            ContractsRepository(gateway, session),
            ClientsRepository(FakeClientsGateway(), session, FakeClientsCache()),
            DashboardRepository(FakeDashboardGateway(), session, FakeDashboardCache()),
        )
    }

    @Test
    fun `the first client is selected and its contracts load`() = runTest {
        val vm = viewModel(FakeContractsGateway())
        advanceUntilIdle()
        assertEquals("c1", vm.uiState.value.selectedClientId)
        assertEquals(1, vm.uiState.value.contracts.size)
        assertEquals(1, vm.uiState.value.equipments.size)
    }

    @Test
    fun `creating a fixed contract sends the hourly shape with the monthly fee`() = runTest {
        val gateway = FakeContractsGateway()
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.openNewContract()
        vm.onContractTypeChange(ContractFormLogic.TYPE_FIXED)
        vm.onMonthlyFeeChange(TextFieldValue("195000"))
        vm.saveContract()
        advanceUntilIdle()
        val sent = gateway.createdContract
        assertNotNull(sent)
        assertEquals(ContractFormLogic.MODE_HOURLY, sent!!.billingMode)
        assertEquals(ContractFormLogic.TYPE_FIXED, sent.contractType)
        assertEquals(195000L, sent.monthlyFeeCents)
        assertEquals(0, sent.includedVisits)
        assertNull(vm.uiState.value.contractForm)
        assertNotNull(vm.uiState.value.notice)
    }

    @Test
    fun `a fixed contract with zero fee never reaches the server`() = runTest {
        val gateway = FakeContractsGateway()
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.openNewContract()
        vm.onContractTypeChange(ContractFormLogic.TYPE_FIXED)
        vm.onMonthlyFeeChange(TextFieldValue("0"))
        vm.saveContract()
        advanceUntilIdle()
        assertNull(gateway.createdContract)
        assertEquals(
            "Informe uma mensalidade maior que zero para o contrato mensal fixo.",
            vm.uiState.value.contractForm?.errors?.monthlyFee,
        )
    }

    @Test
    fun `creating a retainer sends quota and fee`() = runTest {
        val gateway = FakeContractsGateway()
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.openNewContract()
        vm.onBillingModeChange(ContractFormLogic.MODE_RETAINER)
        vm.onIncludedVisitsChange("4")
        vm.onRetainerChange(TextFieldValue("125000"))
        vm.saveContract()
        advanceUntilIdle()
        val sent = gateway.createdContract
        assertNotNull(sent)
        assertEquals(ContractFormLogic.MODE_RETAINER, sent!!.billingMode)
        assertEquals(4, sent.includedVisits)
        assertEquals(125000L, sent.retainerFeeCents)
        assertNull(sent.monthlyFeeCents)
    }

    @Test
    fun `an overlapping rate lands as the house alert and the form stays open`() = runTest {
        val gateway = FakeContractsGateway().apply {
            failure = ContractApiException(409, "overlapping_rate_schedule", "overlap")
        }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        val contract = vm.uiState.value.contracts.first()
        vm.openRates(contract)
        advanceUntilIdle()
        vm.openNewRate()
        vm.saveRate()
        advanceUntilIdle()
        val form = vm.uiState.value.rateForm
        assertNotNull(form)
        assertEquals("A vigência não foi salva", form!!.alert?.title)
        assertEquals(
            "A vigência se sobrepõe a outra. Revise a data informada.",
            form.alert?.body,
        )
    }

    @Test
    fun `a trash refusal explains itself by the list`() = runTest {
        val gateway = FakeContractsGateway().apply {
            failure = ContractApiException(409, "contract_has_closings", "has closings")
        }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        val contract = vm.uiState.value.contracts.first()
        vm.requestTrashContract(contract)
        vm.confirmTrashContract()
        advanceUntilIdle()
        assertNull(vm.uiState.value.pendingTrashContract)
        assertEquals(
            "Não é possível excluir o contrato: existem fechamentos ou eventos de fechamento vinculados.",
            vm.uiState.value.listAlert?.body,
        )
    }

    @Test
    fun `a new rate form opens on the operators today under a foreign device zone`() = runTest {
        val originalZone = TimeZone.getDefault()
        val operatorToday = LocalDate.now(BrFormat.OPERATOR_ZONE)
        // UTC+14 and UTC-11 are 25 hours apart, so one of them always
        // disagrees with São Paulo about today's date.
        val foreign = listOf("Pacific/Kiritimati", "Pacific/Midway")
            .map { java.time.ZoneId.of(it) }
            .first { LocalDate.now(it) != operatorToday }
        TimeZone.setDefault(TimeZone.getTimeZone(foreign))
        try {
            val gateway = FakeContractsGateway()
            val vm = viewModel(gateway)
            advanceUntilIdle()
            val contract = vm.uiState.value.contracts.first()
            vm.openRates(contract)
            advanceUntilIdle()
            vm.openNewRate()
            val form = vm.uiState.value.rateForm
            assertNotNull(form)
            assertEquals(
                EntryFormLogic.formatDateBr(operatorToday.toString()),
                form!!.effectiveFrom.text,
            )
        } finally {
            TimeZone.setDefault(originalZone)
        }
    }

    @Test
    fun `a duplicated equipment name lands on the name field, not on an alert`() = runTest {
        val serverSentence = "Já existe um equipamento com este nome neste cliente. " +
            "Equipamentos com o mesmo nome confundem a escolha da máquina nos lançamentos; " +
            "escolha um nome diferente."
        val gateway = FakeContractsGateway().apply {
            failure = ContractApiException(409, "equipment_name_duplicated", serverSentence)
        }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.openNewEquipment()
        vm.onEquipmentNameChange("Forno")
        vm.saveEquipment()
        advanceUntilIdle()
        val form = vm.uiState.value.equipmentForm
        assertNotNull(form)
        assertEquals(serverSentence, form!!.nameError)
        assertNull(form.alert)
        assertEquals(false, form.isSaving)
        // Typing retires the refusal from the field.
        vm.onEquipmentNameChange("Forno industrial")
        assertNull(vm.uiState.value.equipmentForm?.nameError)
    }

    @Test
    fun `renaming an equipment to a sibling name also lands on the name field`() = runTest {
        val gateway = FakeContractsGateway().apply {
            failure = ContractApiException(409, "equipment_name_duplicated", "nome em uso")
        }
        val vm = viewModel(gateway)
        advanceUntilIdle()
        vm.openEditEquipment(vm.uiState.value.equipments.first())
        vm.onEquipmentNameChange("Freezer")
        vm.saveEquipment()
        advanceUntilIdle()
        val form = vm.uiState.value.equipmentForm
        assertNotNull(form)
        assertEquals("nome em uso", form!!.nameError)
        assertNull(form.alert)
        // The refusal is per client: switching the client retires it too.
        vm.onEquipmentClientChange("c2")
        assertNull(vm.uiState.value.equipmentForm?.nameError)
    }

    private fun rateViewModel(gateway: FakeContractsGateway): ContractRateViewModel {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        return ContractRateViewModel(ContractsRepository(gateway, session))
    }

    @Test
    fun `a slow vigencia from the previous contract cannot overwrite the current one`() = runTest {
        val gateway = FakeContractsGateway().apply {
            ratesByContract["A"] = listOf(RateDto("ra", "A", "2026-01-01", null, "08:00", "18:00", "22:00", 20000, 28600, 33000))
            ratesByContract["B"] = listOf(RateDto("rb", "B", "2026-06-01", null, "08:00", "18:00", "22:00", 20000, 28600, 33000))
        }
        val gateA = kotlinx.coroutines.CompletableDeferred<Unit>()
        val gateB = kotlinx.coroutines.CompletableDeferred<Unit>()
        gateway.rateGates["A"] = gateA
        gateway.rateGates["B"] = gateB
        val vm = rateViewModel(gateway)
        vm.load("A", "2026-12")
        advanceUntilIdle()
        vm.load("B", "2026-12")
        advanceUntilIdle()
        gateB.complete(Unit)
        advanceUntilIdle()
        assertEquals("2026-06-01", vm.vigenteDesde.value)
        gateA.complete(Unit)
        advanceUntilIdle()
        assertEquals("2026-06-01", vm.vigenteDesde.value)
    }

    @Test
    fun `a failed vigencia read is not remembered and can be retried`() = runTest {
        val gateway = FakeContractsGateway().apply {
            ratesByContract["A"] = listOf(RateDto("ra", "A", "2026-01-01", null, "08:00", "18:00", "22:00", 20000, 28600, 33000))
            ratesByContract["B"] = listOf(RateDto("rb", "B", "2026-06-01", null, "08:00", "18:00", "22:00", 20000, 28600, 33000))
            rateFailures["B"] = NetworkException()
        }
        val vm = rateViewModel(gateway)
        vm.load("A", "2026-12")
        advanceUntilIdle()
        assertEquals("2026-01-01", vm.vigenteDesde.value)
        vm.load("B", "2026-12")
        advanceUntilIdle()
        assertNull(vm.vigenteDesde.value)
        gateway.rateFailures.remove("B")
        vm.load("B", "2026-12")
        advanceUntilIdle()
        assertEquals("2026-06-01", vm.vigenteDesde.value)
    }

    @Test
    fun `renaming or deleting a client updates the contracts client list`() = runTest {
        val store = FakeStore().apply {
            saved = StoredSession(
                accessToken = "access", refreshToken = "refresh",
                accessExpiresAtEpochSec = Long.MAX_VALUE / 2,
                userId = "u1", userName = "Ronaldo Mendes", userEmail = "op@example.com",
                mfaEnabled = false, sessionExpiresAt = null,
            )
        }
        val session = SessionManager(FakeAuthGateway(), store, "Emulator")
        val clientsGateway = FakeClientsGateway()
        val clientsRepository = ClientsRepository(clientsGateway, session, FakeClientsCache())
        val vm = ContractsViewModel(
            ContractsRepository(FakeContractsGateway(), session),
            clientsRepository,
            DashboardRepository(FakeDashboardGateway(), session, FakeDashboardCache()),
        )
        advanceUntilIdle()
        assertEquals("Mercado Bom Dia", vm.uiState.value.selectedClient?.name)

        clientsRepository.update("c1", "Mercado Bom Dia Renomeado", null)
        advanceUntilIdle()
        assertEquals("Mercado Bom Dia Renomeado", vm.uiState.value.selectedClient?.name)

        clientsRepository.delete("c1")
        advanceUntilIdle()
        assertEquals("c2", vm.uiState.value.selectedClientId)
        assertEquals("Padaria Aurora", vm.uiState.value.selectedClient?.name)
    }
}
