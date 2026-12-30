package com.rmasolucoes.app.data.closings

import com.rmasolucoes.app.core.network.AuthGateway
import com.rmasolucoes.app.core.network.AuthResponseDto
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ClosingApiException
import com.rmasolucoes.app.core.network.ClosingDetailDto
import com.rmasolucoes.app.core.network.ClosingDto
import com.rmasolucoes.app.core.network.ClosingsGateway
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.ContractInputDto
import com.rmasolucoes.app.core.network.ContractsGateway
import com.rmasolucoes.app.core.network.ContractUpdateDto
import com.rmasolucoes.app.core.network.EquipmentInputDto
import com.rmasolucoes.app.core.network.EquipmentListItemDto
import com.rmasolucoes.app.core.network.RateDto
import com.rmasolucoes.app.core.network.RateInputDto
import com.rmasolucoes.app.core.network.RateUpdateDto
import com.rmasolucoes.app.core.network.CreateClosingInputDto
import com.rmasolucoes.app.core.network.CreateClosingResultDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.EntriesGateway
import com.rmasolucoes.app.core.network.EntryAttachmentDto
import com.rmasolucoes.app.core.network.EntryApiException
import com.rmasolucoes.app.core.network.EntryCalculationDto
import com.rmasolucoes.app.core.network.EntryDto
import com.rmasolucoes.app.core.network.EntryInputDto
import com.rmasolucoes.app.core.network.EntrySaveResultDto
import com.rmasolucoes.app.core.network.EquipmentDto
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.InvoiceInputDto
import com.rmasolucoes.app.core.network.InvoiceResultDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MeDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PaymentInputDto
import com.rmasolucoes.app.core.network.PaymentResultDto
import com.rmasolucoes.app.core.network.RadarDto
import com.rmasolucoes.app.core.network.ReopenInputDto
import com.rmasolucoes.app.core.network.SummaryBreakdownDto
import com.rmasolucoes.app.core.network.SummaryEntryRefDto
import com.rmasolucoes.app.core.network.SummaryPartDto
import com.rmasolucoes.app.core.network.SummaryTotalsDto
import com.rmasolucoes.app.core.network.TransitionInputDto
import com.rmasolucoes.app.core.network.TransitionResultDto
import com.rmasolucoes.app.data.contracts.ContractsRepository
import com.rmasolucoes.app.data.entries.EntriesCacheStore
import com.rmasolucoes.app.data.entries.EntriesMonthData
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionStore
import com.rmasolucoes.app.data.session.StoredSession
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException
import java.time.Instant

class ClosingsRepositoryTest {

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

    private class FakeDashboardGateway : DashboardGateway {
        var failure: Exception? = null
        var summary: MonthSummaryDto = MonthSummaryDto(
            contractId = "ct-1",
            month = "2026-12",
            state = "BILLED",
            hasClosing = true,
            totals = SummaryTotalsDto(amountCents = 228_990, totalMinutes = 600, normalMinutes = 600),
            entries = listOf(SummaryEntryRefDto("e1"), SummaryEntryRefDto("e2")),
            partsTotalCents = 9_990,
            parts = listOf(SummaryPartDto(id = "p1", entryId = "e1", name = "Sensor de temperatura", costCents = 9_990)),
            breakdown = SummaryBreakdownDto(modality = "HOURLY"),
        )

        private fun gate() { failure?.let { throw it } }

        override suspend fun contracts(accessToken: String): List<ContractDto> {
            gate()
            return listOf(ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE"))
        }

        override suspend fun clients(accessToken: String): List<ClientDto> {
            gate()
            return listOf(ClientDto("cl-1", "Mercado Bom Dia", "11222333000181"))
        }

        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto {
            gate()
            return summary
        }

        override suspend fun radar(accessToken: String): RadarDto = RadarDto()
        override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto = InboxPageDto()
        override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
            throw UnsupportedOperationException()
        override suspend fun markAllInboxRead(accessToken: String) {}
        override suspend fun latestRelease(): LatestReleaseDto = LatestReleaseDto()
    }

    private class FakeEntriesGateway : EntriesGateway {
        override suspend fun entries(accessToken: String, contractId: String, month: String): List<EntryDto> = emptyList()
        override suspend fun calculation(accessToken: String, entryId: String): EntryCalculationDto =
            EntryCalculationDto()
        override suspend fun preview(accessToken: String, input: EntryInputDto): EntryCalculationDto =
            EntryCalculationDto()
        override suspend fun create(accessToken: String, input: EntryInputDto): EntrySaveResultDto =
            throw UnsupportedOperationException()
        override suspend fun update(accessToken: String, entryId: String, input: EntryInputDto): EntrySaveResultDto =
            throw UnsupportedOperationException()
        override suspend fun delete(accessToken: String, entryId: String) {}
        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentDto> = emptyList()
        override suspend fun entry(accessToken: String, entryId: String): EntryDto =
            throw UnsupportedOperationException()
        override suspend fun uploadAttachment(accessToken: String, entryId: String, bytes: ByteArray): EntryAttachmentDto =
            throw UnsupportedOperationException()
        override suspend fun attachmentBytes(accessToken: String, entryId: String, attachmentId: String): ByteArray =
            throw UnsupportedOperationException()
        override suspend fun deleteAttachment(accessToken: String, entryId: String, attachmentId: String) {}
    }


    /** Vigências for the contexts H3 reads (auditoria Android 30/12/2026): empty unless a test says otherwise. */
    private class FakeContractsGateway(
        var ratesByContract: Map<String, List<RateDto>> = emptyMap(),
    ) : ContractsGateway {
        override suspend fun contracts(accessToken: String, clientId: String): List<ContractDto> = emptyList()
        override suspend fun createContract(accessToken: String, input: ContractInputDto) = Unit
        override suspend fun updateContract(accessToken: String, contractId: String, input: ContractUpdateDto) = Unit
        override suspend fun deleteContract(accessToken: String, contractId: String) = Unit
        override suspend fun rates(accessToken: String, contractId: String): List<RateDto> =
            ratesByContract[contractId] ?: emptyList()
        override suspend fun createRate(accessToken: String, contractId: String, input: RateInputDto) = Unit
        override suspend fun updateRate(accessToken: String, contractId: String, rateId: String, input: RateUpdateDto) = Unit
        override suspend fun deleteRate(accessToken: String, contractId: String, rateId: String) = Unit
        override suspend fun equipments(accessToken: String, clientId: String): List<EquipmentListItemDto> = emptyList()
        override suspend fun createEquipment(accessToken: String, input: EquipmentInputDto) = Unit
        override suspend fun updateEquipment(accessToken: String, equipmentId: String, input: EquipmentInputDto) = Unit
        override suspend fun deleteEquipment(accessToken: String, equipmentId: String) = Unit
    }

    private class FakeEntriesCache : EntriesCacheStore {
        override suspend fun save(key: String, data: EntriesMonthData, savedAtEpochMs: Long) {}
        override suspend fun load(key: String): Pair<EntriesMonthData, Long>? = null
        override suspend fun clear() {}
    }

    private class FakeClosingsGateway : ClosingsGateway {
        var failure: Exception? = null
        var closingRow: ClosingDto? = ClosingDto(
            id = "fech-1", contractId = "ct-1", month = "2026-12", state = "BILLED",
            invoiceNumber = "NF-100", invoiceTotalCents = 228_990, differenceCents = 0,
        )
        var detailDto: ClosingDetailDto = ClosingDetailDto(
            id = "fech-1", contractId = "ct-1", month = "2026-12", state = "BILLED",
            invoiceNumber = "NF-100", invoiceTotalCents = 228_990, differenceCents = 0,
        )
        var pdf: ByteArray = "%PDF-1.4 fake".toByteArray()
        val calls = mutableListOf<String>()

        private fun gate() { failure?.let { throw it } }

        override suspend fun closings(accessToken: String, contractId: String, month: String): List<ClosingDto> {
            gate()
            return listOfNotNull(closingRow)
        }

        override suspend fun detail(accessToken: String, closingId: String): ClosingDetailDto {
            gate()
            return detailDto
        }

        override suspend fun create(accessToken: String, input: CreateClosingInputDto): CreateClosingResultDto {
            gate()
            calls += "create:${input.contractId}:${input.month}"
            return CreateClosingResultDto("fech-1", input.contractId, input.month, "DRAFT")
        }

        override suspend fun transition(accessToken: String, closingId: String, input: TransitionInputDto): TransitionResultDto {
            gate()
            calls += "transition:$closingId:${input.to}"
            return TransitionResultDto(closingId, input.to)
        }

        override suspend fun registerInvoice(accessToken: String, closingId: String, input: InvoiceInputDto): InvoiceResultDto {
            gate()
            calls += "invoice:$closingId:${input.number}:${input.totalCents}"
            return InvoiceResultDto(input.number, input.totalCents, input.issuedAt, input.dueDate, 0, true)
        }

        override suspend fun registerPayment(accessToken: String, closingId: String, input: PaymentInputDto): PaymentResultDto {
            gate()
            calls += "payment:$closingId:${input.amountCents}:${input.pixReference}:${input.previousPaymentId}"
            return PaymentResultDto(
                closingId, "PAID",
                com.rmasolucoes.app.core.network.ClosingPaymentDto(
                    id = "pay-1", closingId = closingId, amountCents = input.amountCents,
                    payerCnpj = input.payerCnpj, pixReference = input.pixReference,
                ),
            )
        }

        override suspend fun reopen(accessToken: String, closingId: String, input: ReopenInputDto): TransitionResultDto {
            gate()
            calls += "reopen:$closingId:${input.reason}"
            return TransitionResultDto(closingId, "DRAFT")
        }

        override suspend fun pdfBytes(accessToken: String, closingId: String): ByteArray {
            gate()
            return pdf
        }
    }

    private class FakeCache : ClosingsCacheStore {
        val snapshots = mutableMapOf<String, Pair<ClosingMonthData, Long>>()
        var failOnSave: Boolean = false
        override suspend fun save(key: String, data: ClosingMonthData, savedAtEpochMs: Long) {
            if (failOnSave) throw IllegalStateException("keystore unavailable")
            snapshots[key] = data to savedAtEpochMs
        }
        override suspend fun load(key: String): Pair<ClosingMonthData, Long>? = snapshots[key]
        override suspend fun clear() { snapshots.clear() }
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

    private fun repository(
        closings: FakeClosingsGateway,
        dashboard: FakeDashboardGateway,
        cache: FakeCache,
    ): ClosingsRepository {
        val session = sessionManager()
        val entriesRepository = EntriesRepository(FakeEntriesGateway(), dashboard, ContractsRepository(FakeContractsGateway(), session), session, FakeEntriesCache())
        val repo = ClosingsRepository(closings, dashboard, entriesRepository, session, cache)
        repo.now = { Instant.parse("2026-12-19T12:00:00Z") }
        return repo
    }

    private val contract = ContractDto("ct-1", "cl-1", "HOURLY_FROM_FIRST_VISIT", "VARIABLE")

    @Test
    fun theMonthCarriesTheServersSummaryAndTheClosingDetail() = runTest {
        val load = repository(FakeClosingsGateway(), FakeDashboardGateway(), FakeCache())
            .loadMonth(contract, "Mercado Bom Dia", "11222333000181", "2026-12")

        assertNull(load.cachedAtEpochMs)
        assertEquals(228_990L, load.data.totalCents) // the summary's total, never a local sum
        assertEquals(2, load.data.visitsCount)
        assertEquals(9_990L, load.data.partsTotalCents)
        assertEquals("Sensor de temperatura", load.data.parts.single().name)
        assertEquals("BILLED", load.data.closing?.state)
        assertEquals("NF-100", load.data.closing?.invoiceNumber)
        assertEquals("Contrato por hora", load.data.contractLabel)
    }

    @Test
    fun aCacheSaveFailureNeverDiscardsAValidServerResponse() = runTest {
        val cache = FakeCache().apply { failOnSave = true }
        val load = repository(FakeClosingsGateway(), FakeDashboardGateway(), cache)
            .loadMonth(contract, "Mercado Bom Dia", "11222333000181", "2026-12")
        assertNull(load.cachedAtEpochMs)
        assertEquals(228_990L, load.data.totalCents)
        assertTrue(cache.snapshots.isEmpty())
    }

    @Test
    fun aMonthWithoutClosingLoadsWithNoClosing() = runTest {
        val gateway = FakeClosingsGateway().apply { closingRow = null }
        val load = repository(gateway, FakeDashboardGateway(), FakeCache())
            .loadMonth(contract, "Mercado Bom Dia", null, "2026-12")
        assertNull(load.data.closing)
    }

    @Test
    fun networkFailureServesTheCachedMonthMarkedWithItsTime() = runTest {
        val gateway = FakeClosingsGateway()
        val dashboard = FakeDashboardGateway()
        val cache = FakeCache()
        val repo = repository(gateway, dashboard, cache)
        repo.loadMonth(contract, "Mercado Bom Dia", null, "2026-12")

        gateway.failure = NetworkException(IOException("offline"))
        val stale = repo.loadMonth(contract, "Mercado Bom Dia", null, "2026-12")
        assertTrue(stale.fromCache)
        assertEquals(Instant.parse("2026-12-19T12:00:00Z").toEpochMilli(), stale.cachedAtEpochMs)
        assertEquals("BILLED", stale.data.closing?.state)
    }

    @Test
    fun anAuthFailureIsNeverMaskedByTheCache() = runTest {
        val gateway = FakeClosingsGateway()
        val cache = FakeCache()
        val repo = repository(gateway, FakeDashboardGateway(), cache)
        repo.loadMonth(contract, "Mercado Bom Dia", null, "2026-12")

        gateway.failure = ClosingApiException(401, "unauthorized")
        try {
            repo.loadMonth(contract, "Mercado Bom Dia", null, "2026-12")
            fail("the 401 must surface")
        } catch (error: ClosingApiException) {
            assertEquals(401, error.httpStatus)
        }
    }

    @Test
    fun writesReachTheGatewayWithTheServersOwnInputs() = runTest {
        val gateway = FakeClosingsGateway()
        val repo = repository(gateway, FakeDashboardGateway(), FakeCache())

        repo.create("ct-1", "2026-12")
        repo.transition("fech-1", "SENT")
        repo.registerInvoice("fech-1", InvoiceInputDto("NF-100", 228_990, "2026-12-19"))
        val payment = repo.registerPayment(
            "fech-1",
            PaymentInputDto(228_990, "11222333000181", "PIX-ABC-123", previousPaymentId = null),
        )
        repo.reopen("fech-1", "Fatura com valor errado")

        assertEquals("PAID", payment.state)
        assertEquals(
            listOf(
                "create:ct-1:2026-12",
                "transition:fech-1:SENT",
                "invoice:fech-1:NF-100:228990",
                "payment:fech-1:228990:PIX-ABC-123:null",
                "reopen:fech-1:Fatura com valor errado",
            ),
            gateway.calls,
        )
    }

    @Test
    fun thePdfIsVerifiedAsARealPdf() = runTest {
        val gateway = FakeClosingsGateway()
        val repo = repository(gateway, FakeDashboardGateway(), FakeCache())
        assertTrue(repo.pdfBytes("fech-1").isNotEmpty())

        gateway.pdf = "<html>not a pdf</html>".toByteArray()
        try {
            repo.pdfBytes("fech-1")
            fail("a non-PDF body must be refused")
        } catch (error: ClosingApiException) {
            assertEquals("pdf_generation_failed", error.code)
        }
    }

    @Test
    fun entryExceptionsAreNotPartOfThisLayer() {
        // Guard against accidental coupling: the closings layer surfaces its
        // own exception type, so the ViewModel can tell a closing refusal
        // (with its structured body) from an entries one.
        val error: Exception = ClosingApiException(409, "closing_exists")
        assertTrue(error !is EntryApiException)
    }
}
