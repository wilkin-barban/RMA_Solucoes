package com.rmasolucoes.app.data.entries

import com.rmasolucoes.app.core.network.ApiException
import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.EntriesGateway
import com.rmasolucoes.app.core.network.EntryApiException
import com.rmasolucoes.app.core.network.EntryCalculationDto
import com.rmasolucoes.app.core.network.EntryErrorMessages
import com.rmasolucoes.app.core.network.EntryInputDto
import com.rmasolucoes.app.core.network.EntrySaveResultDto
import com.rmasolucoes.app.core.network.EquipmentDto
import com.rmasolucoes.app.core.network.NetworkException
import com.rmasolucoes.app.data.session.SessionManager
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** The persisted entries read-cache (decision 2A), behind an interface for JVM tests. */
interface EntriesCacheStore {
    suspend fun save(key: String, data: EntriesMonthData, savedAtEpochMs: Long)
    suspend fun load(key: String): Pair<EntriesMonthData, Long>?
    suspend fun clear()
}

/** One client with its contracts: the Lançamentos navigation context. */
data class ClientContext(
    val client: ClientDto,
    val contracts: List<ContractDto>,
)

/**
 * Lançamentos against the server's own pieces: the context (clients and
 * contracts, shared with the Dashboard gateway), the month's entries with
 * each row's amount read from the server's per-entry calculation — the list
 * itself carries none, exactly like the web panel — and the month total
 * from the server's summary.
 *
 * Offline rule (decision 2A): a network failure or a server error serves
 * the last good snapshot of that contract+month, marked with its time; an
 * authentication failure is never masked by the cache. Writes are never
 * queued offline: without a connection they fail with the network message
 * and nothing is persisted locally.
 */
@Singleton
class EntriesRepository @Inject constructor(
    private val gateway: EntriesGateway,
    private val dashboardGateway: DashboardGateway,
    private val sessionManager: SessionManager,
    private val cache: EntriesCacheStore,
) {

    internal var now: () -> Instant = { Instant.now() }

    /**
     * Amounts the save answers carried (PR #55): if a just-saved row's own
     * recalculation fails transiently, the row keeps the value the server
     * calculated inside the write instead of falling into the error state.
     */
    private val seededAmounts = mutableMapOf<String, Long>()

    suspend fun contexts(): List<ClientContext> {
        val token = sessionManager.validAccessToken()
        val clientsById = dashboardGateway.clients(token).associateBy { it.id }
        return dashboardGateway.contracts(token)
            .groupBy { it.clientId }
            .mapNotNull { (clientId, contracts) ->
                val client = clientsById[clientId] ?: return@mapNotNull null
                ClientContext(client, contracts.sortedByDescending { it.active })
            }
            .sortedBy { it.client.name.lowercase() }
    }

    suspend fun loadMonth(contract: ContractDto, clientName: String, month: String): EntriesLoad {
        val key = "${contract.id}:$month"
        try {
            val data = fetchMonth(contract, clientName, month)
            cache.save(key, data, now().toEpochMilli())
            return EntriesLoad(data, cachedAtEpochMs = null)
        } catch (error: NetworkException) {
            return cachedOrThrow(key, error)
        } catch (error: EntryApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(key, error)
            throw error
        } catch (error: ApiException) {
            if (error.httpStatus >= 500) return cachedOrThrow(key, error)
            throw error
        }
    }

    /** Re-reads one row's calculation (the list's "Erro · recalcular" retry). */
    suspend fun recalculate(entryId: String): EntryCalculationDto {
        val token = sessionManager.validAccessToken()
        return gateway.calculation(token, entryId)
    }

    suspend fun equipments(clientId: String): List<EquipmentDto> {
        val token = sessionManager.validAccessToken()
        return gateway.equipments(token, clientId)
    }

    suspend fun preview(input: EntryInputDto): EntryCalculationDto {
        val token = sessionManager.validAccessToken()
        return gateway.preview(token, input)
    }

    suspend fun create(input: EntryInputDto): EntrySaveResultDto {
        val token = sessionManager.validAccessToken()
        val saved = gateway.create(token, input)
        saved.amountCents?.let { seededAmounts[saved.id] = it }
        return saved
    }

    suspend fun update(entryId: String, input: EntryInputDto): EntrySaveResultDto {
        val token = sessionManager.validAccessToken()
        val saved = gateway.update(token, entryId, input)
        saved.amountCents?.let { seededAmounts[saved.id] = it }
        return saved
    }

    suspend fun delete(entryId: String) {
        val token = sessionManager.validAccessToken()
        gateway.delete(token, entryId)
        seededAmounts.remove(entryId)
    }

    private suspend fun cachedOrThrow(key: String, original: Exception): EntriesLoad {
        val snapshot = cache.load(key) ?: throw original
        return EntriesLoad(snapshot.first, cachedAtEpochMs = snapshot.second)
    }

    private suspend fun fetchMonth(contract: ContractDto, clientName: String, month: String): EntriesMonthData {
        val token = sessionManager.validAccessToken()
        val entries = gateway.entries(token, contract.id, month)
        val summary = dashboardGateway.monthSummary(token, contract.id, month)
        val equipmentNames = runCatching { gateway.equipments(token, contract.clientId) }
            .getOrDefault(emptyList())
            .associate { it.id to it.name }
        // The summary already carries the month's parts: keep each visit's
        // share for its card, instead of discarding everything but the total.
        val partsByEntry: Map<String, Long> = summary.parts
            .mapNotNull { part -> part.entryId?.let { it to part.costCents } }
            .groupBy({ it.first }, { it.second })
            .mapValues { (_, costs) -> costs.sum() }
        val items = coroutineScope {
            entries.map { entry ->
                async {
                    val calculation = runCatching { gateway.calculation(token, entry.id) }
                    val calc = calculation.getOrNull()
                    val base = when {
                        calc != null -> EntryListItem(entry, calc.amountCents, null, calc)
                        seededAmounts.containsKey(entry.id) ->
                            EntryListItem(entry, seededAmounts[entry.id], null, null)
                        else -> EntryListItem(
                            entry = entry,
                            amountCents = null,
                            calcError = (calculation.exceptionOrNull() as? EntryApiException)
                                ?.let { EntryErrorMessages.forError(it.code, it.serverMessage, it.detail) }
                                ?: "Não foi possível calcular o valor desta visita agora.",
                            calculation = null,
                        )
                    }
                    base.copy(partsCents = partsByEntry[entry.id] ?: 0)
                }
            }.awaitAll()
        }
        return EntriesMonthData(
            contractId = contract.id,
            clientId = contract.clientId,
            clientName = clientName,
            contractLabel = contractLabel(contract),
            fixedMonthly = contract.contractType == "FIXED_MONTHLY",
            month = month,
            items = items,
            equipmentNames = equipmentNames,
            totalCents = summary.totals.amountCents,
            partsTotalCents = summary.partsTotalCents,
            fixedFeeCents = summary.breakdown?.fixedFeeCents,
            retainerFeeCents = summary.breakdown?.retainerFeeCents,
            closingState = if (summary.hasClosing) summary.state else null,
        )
    }

    private fun contractLabel(contract: ContractDto): String = when {
        contract.contractType == "FIXED_MONTHLY" -> "Mensal fixo"
        contract.billingMode == "RETAINER_WITH_INCLUDED_VISITS" -> "Abono"
        else -> "Contrato por hora"
    }
}
