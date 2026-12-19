package com.rmasolucoes.app.data.inbox

import com.rmasolucoes.app.core.network.InboxItemDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class InboxNotificationLogicTest {

    private fun item(
        id: String,
        level: String,
        createdAt: String = "2026-12-19T10:00:00.000Z",
        readAt: String? = null,
        kind: String = "month_summary",
    ) = InboxItemDto(
        id = id,
        kind = kind,
        level = level,
        title = "Título $id",
        message = "Mensagem $id",
        createdAt = createdAt,
        readAt = readAt,
    )

    @Test
    fun `a single new alert becomes its own notification`() {
        val alert = item("a1", "alert", kind = "invoice_below_total")
        val plan = InboxNotificationLogic.plan(listOf(alert), emptySet())
        assertEquals(listOf(NotificationPost.AlertSingle(alert)), plan.posts)
        assertEquals(setOf("a1"), plan.notifiedIds)
    }

    @Test
    fun `several alerts in one poll become one grouped notification`() {
        val first = item("a1", "alert", createdAt = "2026-12-19T09:00:00.000Z")
        val second = item("a2", "alert", createdAt = "2026-12-19T10:00:00.000Z")
        val plan = InboxNotificationLogic.plan(listOf(second, first), emptySet())
        assertEquals(1, plan.posts.size)
        val post = plan.posts.single() as NotificationPost.AlertGroup
        assertEquals(2, post.count)
        assertEquals(listOf(first, second), post.items)
        assertEquals(second, post.latest)
        assertEquals(setOf("a1", "a2"), plan.notifiedIds)
    }

    @Test
    fun `reminders group silently and info never leaves the centre`() {
        val reminder = item("r1", "reminder")
        val info = item("i1", "info")
        val plan = InboxNotificationLogic.plan(listOf(reminder, info), emptySet())
        assertEquals(
            listOf(NotificationPost.ReminderGroup(1, reminder, listOf(reminder))),
            plan.posts,
        )
        assertEquals(setOf("r1"), plan.notifiedIds)
    }

    @Test
    fun `already notified and already read notices are never notified again`() {
        val notified = item("a1", "alert")
        val read = item("a2", "alert", readAt = "2026-12-19T11:00:00.000Z")
        val plan = InboxNotificationLogic.plan(listOf(notified, read), setOf("a1"))
        assertTrue(plan.posts.isEmpty())
        assertEquals(setOf("a1"), plan.notifiedIds)
    }

    @Test
    fun `the dedupe memory keeps ids still visible in the window`() {
        val old = item("a1", "alert")
        val plan = InboxNotificationLogic.plan(listOf(old), setOf("a1", "gone"))
        // "gone" fell out of the window and out of the memory; "a1" stays.
        assertEquals(setOf("a1"), plan.notifiedIds)
    }
}
