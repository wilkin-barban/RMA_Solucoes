package com.rmasolucoes.app.data.closings

import com.rmasolucoes.app.data.cache.saveCacheBestEffort

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.ClosingApiException
import com.rmasolucoes.app.core.network.ClosingDetailDto
import com.rmasolucoes.app.core.network.ClosingErrorBody
import com.rmasolucoes.app.core.network.ClosingsGateway
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.CreateClosingInputDto
import com.rmasolucoes.app.core.network.CreateClosingResultDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.InvoiceInputDto
import com.rmasolucoes.app.core.network.InvoiceResultDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.core.network.PaymentInputDto
import com.rmasolucoes.app.core.network.PaymentResultDto
import com.rmasolucoes.app.core.network.ReopenInputDto
import com.rmasolucoes.app.core.network.TransitionInputDto
import com.rmasolucoes.app.core.network.TransitionResultDto
import com.rmasolucoes.app.data.entries.ClientContext
import com.rmasolucoes.app.data.entries.EntriesRepository
import com.rmasolucoes.app.data.session.SessionManager
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** The persisted closings read-cache (decision 2A), behind an interface for JVM tests. */
interface ClosingsCacheStore {
    suspend fun save(key: String, data: ClosingMonthData, savedAtEpochMs: Long)
    suspend fun load(key: String): Pair<ClosingMonthData, Long>?
    suspend fun clear()
}

/**
 * Fechamento against the server's own pieces: the month summary (the total,
 * live while the closing is a draft and frozen afterwards — the server
 * answers the snapshot itself), the closing of the month with its payments
 * and event history, and every write the web panel offers (create, advance,
 * invoice, payment, reopen, PDF).
 *
 * Offline rule (decision 2A): a network failure or a server error serves
 * the last good snapshot of that contract+month, marked with its time; an
 * authentication failure is never masked by the cache. Writes and
 * transitions always go online or fail honestly — nothing is queued, and a
 * payment is never retried silently (its uncertain result is verified by
 * re-reading the detail, like the web does).
 */
@Singleton
class ClosingsRepository @Inject constructor(
    private val gateway: ClosingsGateway,
    private val dashboardGateway: DashboardGateway,
    private val entriesRepository: EntriesRepository,
    private val sessionManager: SessionManager,
    private val cache: ClosingsCacheStore,
) {

    internal var now: () -> Instant = { Instant.now() }

    /** The same client/contract context Lançamentos navigates. */
    suspend fun contexts(): List<ClientContext> = entriesRepository.contexts()

    suspend fun loadMonth(contract: ContractDto, clientName: String, clientCnpj: String?, month: String): ClosingLoad {
        val key = "${contract.id}:$month"
        try {
            val data = fetchMonth(contract, clientName, clientCnpj, month)
            // Best-effort snapshot, like the clients repository: a cache
            // write failure (the Fase 7 encryption hitting a broken
            // Keystore, a full disk) must never discard a valid server
            // response — the month is served anyway, uncached.
            saveCacheBestEffort("ClosingsCache") { cache.save(key, data, now().toEpochMilli()) }
            return ClosingLoad(data, cachedAtEpochMs = null)
        } catch (error: NetworkException) {
            return cachedOrThrow(key, error)
        } catch (error: ClosingApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(key, error)
            throw error
        } catch (error: ApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(key, error)
            throw error
        }
    }

    /** A fresh detail read — the payment verification path after an uncertain result. */
    suspend fun detail(closingId: String): ClosingDetailDto {
        val token = sessionManager.validAccessToken()
        return gateway.detail(token, closingId)
    }

    suspend fun create(contractId: String, month: String): CreateClosingResultDto {
        val token = sessionManager.validAccessToken()
        return gateway.create(token, CreateClosingInputDto(contractId, month))
    }

    suspend fun transition(closingId: String, to: String): TransitionResultDto {
        val token = sessionManager.validAccessToken()
        return gateway.transition(token, closingId, TransitionInputDto(to = to))
    }

    suspend fun registerInvoice(closingId: String, input: InvoiceInputDto): InvoiceResultDto {
        val token = sessionManager.validAccessToken()
        return gateway.registerInvoice(token, closingId, input)
    }

    suspend fun registerPayment(closingId: String, input: PaymentInputDto): PaymentResultDto {
        val token = sessionManager.validAccessToken()
        return gateway.registerPayment(token, closingId, input)
    }

    suspend fun reopen(closingId: String, reason: String): TransitionResultDto {
        val token = sessionManager.validAccessToken()
        return gateway.reopen(token, closingId, ReopenInputDto(reason))
    }

    /**
     * The server's PDF of the closing, verified as a real PDF before it is
     * offered to the share sheet: the endpoint answers PDF bytes, and
     * anything else (an error page, a truncated body) is refused here.
     */
    suspend fun pdfBytes(closingId: String): ByteArray {
        val token = sessionManager.validAccessToken()
        val bytes = gateway.pdfBytes(token, closingId)
        val magic = byteArrayOf('%'.code.toByte(), 'P'.code.toByte(), 'D'.code.toByte(), 'F'.code.toByte(), '-'.code.toByte())
        val isPdf = bytes.size > magic.size && magic.indices.all { bytes[it] == magic[it] }
        if (!isPdf) {
            throw ClosingApiException(
                500,
                ClosingErrorBody(
                    error = "pdf_generation_failed",
                    message = "O servidor não devolveu um PDF válido do fechamento.",
                ),
            )
        }
        return bytes
    }

    private suspend fun cachedOrThrow(key: String, original: Exception): ClosingLoad {
        val snapshot = cache.load(key) ?: throw original
        return ClosingLoad(snapshot.first, cachedAtEpochMs = snapshot.second)
    }

    private suspend fun fetchMonth(
        contract: ContractDto,
        clientName: String,
        clientCnpj: String?,
        month: String,
    ): ClosingMonthData {
        val token = sessionManager.validAccessToken()
        val summary = dashboardGateway.monthSummary(token, contract.id, month)
        val closingRow = gateway.closings(token, contract.id, month).firstOrNull()
        val detail = closingRow?.let { gateway.detail(token, it.id) }
        return ClosingMonthData(
            contractId = contract.id,
            clientId = contract.clientId,
            clientName = clientName,
            clientCnpj = clientCnpj,
            contractLabel = contractLabel(contract),
            fixedMonthly = contract.contractType == "FIXED_MONTHLY",
            month = month,
            totalCents = summary.totals.amountCents,
            normalMinutes = summary.totals.normalMinutes,
            extraMinutes = summary.totals.extraMinutes,
            specialMinutes = summary.totals.specialMinutes,
            totalMinutes = summary.totals.totalMinutes,
            partsTotalCents = summary.partsTotalCents,
            parts = summary.parts.map { SummaryPartItem.from(it) },
            visits = summary.entries.map { SummaryVisitRef(it.id, it.date) },
            visitsCount = summary.entries.size,
            includedVisits = summary.breakdown?.includedVisits ?: 0,
            includedUsed = summary.breakdown?.includedUsed ?: 0,
            excessVisits = summary.breakdown?.excessVisits ?: 0,
            workedMinutes = summary.breakdown?.workedMinutes ?: 0,
            retainerFeeCents = summary.breakdown?.retainerFeeCents,
            fixedFeeCents = summary.breakdown?.fixedFeeCents,
            closing = detail,
        )
    }

    private fun contractLabel(contract: ContractDto): String = when {
        contract.contractType == "FIXED_MONTHLY" -> "Mensal fixo"
        contract.billingMode == "RETAINER_WITH_INCLUDED_VISITS" -> "Abono"
        else -> "Contrato por hora"
    }
}
