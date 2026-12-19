package com.rmasolucoes.app.data.inbox

import com.rmasolucoes.app.core.network.ClientDto
import com.rmasolucoes.app.core.network.ContractDto
import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.core.network.InboxItemDto
import com.rmasolucoes.app.core.network.InboxPageDto
import com.rmasolucoes.app.core.network.LatestReleaseDto
import com.rmasolucoes.app.core.network.MonthSummaryDto
import com.rmasolucoes.app.core.network.RadarDto
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

class InboxPollerTest {

    private class FakeGateway(var page: InboxPageDto) : DashboardGateway {
        override suspend fun contracts(accessToken: String): List<ContractDto> = emptyList()
        override suspend fun clients(accessToken: String): List<ClientDto> = emptyList()
        override suspend fun monthSummary(accessToken: String, contractId: String, month: String): MonthSummaryDto =
            MonthSummaryDto(contractId = contractId, month = month)
        override suspend fun radar(accessToken: String): RadarDto = RadarDto()
        override suspend fun inbox(accessToken: String, limit: Int, beforeId: String?): InboxPageDto = page
        override suspend fun markInboxRead(accessToken: String, id: String): InboxItemDto =
            throw UnsupportedOperationException()
        override suspend fun markAllInboxRead(accessToken: String) = Unit
        override suspend fun latestRelease(): LatestReleaseDto = LatestReleaseDto()
    }

    private class FakeSeenStore(var ids: Set<String> = emptySet()) : NotificationSeenStore {
        override suspend fun notifiedIds(): Set<String> = ids
        override suspend fun saveNotifiedIds(ids: Set<String>) { this.ids = ids }
        override suspend fun clear() { ids = emptySet() }
    }

    private class FakePoster : InboxNotificationPoster {
        val posts = mutableListOf<NotificationPost>()
        override fun post(post: NotificationPost): Boolean { posts += post; return true }
    }

    private fun item(id: String, level: String) = InboxItemDto(
        id = id,
        kind = "invoice_below_total",
        level = level,
        title = "Título $id",
        message = "Mensagem $id",
        createdAt = "2026-12-19T10:00:00.000Z",
    )

    @Test
    fun `a poll posts the new alert once and remembers it`() = runTest {
        val gateway = FakeGateway(InboxPageDto(items = listOf(item("a1", "alert")), unreadCount = 1))
        val seen = FakeSeenStore()
        val poster = FakePoster()
        val poller = InboxPoller(gateway, seen, poster)

        assertEquals(1, poller.poll("token"))
        assertEquals(1, poster.posts.size)
        assertEquals(setOf("a1"), seen.ids)

        // The next poll sees the same mailbox: nothing is posted twice.
        assertEquals(0, poller.poll("token"))
        assertEquals(1, poster.posts.size)
    }

    @Test
    fun `a poll with only info news posts nothing`() = runTest {
        val gateway = FakeGateway(InboxPageDto(items = listOf(item("i1", "info")), unreadCount = 1))
        val poster = FakePoster()
        val poller = InboxPoller(gateway, FakeSeenStore(), poster)
        assertEquals(0, poller.poll("token"))
        assertEquals(0, poster.posts.size)
    }
}
