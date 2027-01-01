package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.MonthSummaryDto
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** One lazy month-summary read: on its way, ready, or refused. */
sealed interface MonthSummarySlot {
    data object Loading : MonthSummarySlot
    data class Ready(val summary: MonthSummaryDto) : MonthSummarySlot
    data object Failed : MonthSummarySlot
}

/**
 * The lazy month-summary reads of the enriched «Detalhe» (01/01/2027): the
 * same discipline the web panel keeps — a summary is fetched once per
 * contract and month, when its month is first opened, and kept for the
 * life of the panel; a failed read stays failed instead of retrying
 * silently under the operator's finger. The store is a plain class over a
 * fetch lambda so the discipline is unit-tested on the JVM; the ViewModel
 * wires it to the dashboard gateway and the session.
 */
class MonthSummaryStore(
    private val scope: CoroutineScope,
    private val fetch: suspend (contractId: String, month: String) -> MonthSummaryDto,
) {

    private val _summaries = MutableStateFlow<Map<String, MonthSummarySlot>>(emptyMap())
    val summaries: StateFlow<Map<String, MonthSummarySlot>> = _summaries.asStateFlow()

    private val requested = mutableSetOf<String>()

    fun ensure(contractId: String, month: String) {
        val key = key(contractId, month)
        if (!requested.add(key)) return
        _summaries.value = _summaries.value + (key to MonthSummarySlot.Loading)
        scope.launch {
            val slot = try {
                MonthSummarySlot.Ready(fetch(contractId, month))
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                MonthSummarySlot.Failed
            }
            _summaries.value = _summaries.value + (key to slot)
        }
    }

    companion object {
        fun key(contractId: String, month: String): String = "$contractId|$month"
    }
}
