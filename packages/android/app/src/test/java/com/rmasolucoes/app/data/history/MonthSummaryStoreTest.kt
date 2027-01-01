package com.rmasolucoes.app.data.history

import com.rmasolucoes.app.core.network.MonthSummaryDto
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The lazy month-summary reads of the enriched «Detalhe» (01/01/2027): the
 * same discipline the web panel keeps — fetched once per contract and
 * month, kept for the life of the panel, and a superseded or failed read
 * never dresses itself up as the answer.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class MonthSummaryStoreTest {

    private fun dto(contractId: String, month: String) =
        MonthSummaryDto(contractId = contractId, month = month, state = "PAID", hasClosing = true)

    @Test
    fun `ensure fetches once per contract and month and keeps the ready summary`() = runTest {
        var calls = 0
        val store = MonthSummaryStore(this) { contractId, month ->
            calls += 1
            dto(contractId, month)
        }
        store.ensure("ctA", "2026-12")
        assertTrue(store.summaries.value["ctA|2026-12"] is MonthSummarySlot.Loading)
        store.ensure("ctA", "2026-12")
        advanceUntilIdle()
        assertEquals(1, calls)
        val slot = store.summaries.value["ctA|2026-12"]
        assertTrue(slot is MonthSummarySlot.Ready)
        assertEquals("ctA", (slot as MonthSummarySlot.Ready).summary.contractId)
        store.ensure("ctA", "2026-12")
        advanceUntilIdle()
        assertEquals(1, calls)
    }

    @Test
    fun `a failed fetch lands in the failed slot and is not retried implicitly`() = runTest {
        var calls = 0
        val store = MonthSummaryStore(this) { _, _ ->
            calls += 1
            throw RuntimeException("boom")
        }
        store.ensure("ctA", "2026-12")
        advanceUntilIdle()
        assertTrue(store.summaries.value["ctA|2026-12"] is MonthSummarySlot.Failed)
        store.ensure("ctA", "2026-12")
        advanceUntilIdle()
        assertEquals(1, calls)
    }

    @Test
    fun `different contracts and months fetch independently`() = runTest {
        val seen = mutableListOf<String>()
        val store = MonthSummaryStore(this) { contractId, month ->
            seen += "$contractId|$month"
            dto(contractId, month)
        }
        store.ensure("ctA", "2026-12")
        store.ensure("ctB", "2026-12")
        store.ensure("ctA", "2026-11")
        advanceUntilIdle()
        assertEquals(listOf("ctA|2026-12", "ctB|2026-12", "ctA|2026-11"), seen)
        assertEquals(3, store.summaries.value.size)
        assertTrue(store.summaries.value.values.all { it is MonthSummarySlot.Ready })
    }
}
