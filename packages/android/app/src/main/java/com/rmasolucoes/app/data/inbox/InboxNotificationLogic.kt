package com.rmasolucoes.app.data.inbox

import com.rmasolucoes.app.core.network.InboxItemDto

/** One system notification to post, decided by [InboxNotificationLogic]. */
sealed interface NotificationPost {
    /** The notices this post speaks for (their ids count as notified). */
    val items: List<InboxItemDto>

    /** One alert on its own: title and body are the notice's own. */
    data class AlertSingle(val item: InboxItemDto) : NotificationPost {
        override val items: List<InboxItemDto> get() = listOf(item)
    }

    /** Several alerts in one poll collapse into one grouped notification. */
    data class AlertGroup(
        val count: Int,
        val latest: InboxItemDto,
        override val items: List<InboxItemDto>,
    ) : NotificationPost

    /** Reminders never make noise; one silent group entry is enough. */
    data class ReminderGroup(
        val count: Int,
        val latest: InboxItemDto,
        override val items: List<InboxItemDto>,
    ) : NotificationPost
}

data class NotificationPlan(
    val posts: List<NotificationPost>,
    /** Ids to remember as already notified (the dedupe memory after this poll). */
    val notifiedIds: Set<String>,
)

/**
 * Which mailbox news becomes system notifications (plan §4 + decision 4A:
 * NO quiet-hours window — only the alert level sounds and vibrates, the
 * reminders arrive silently, and the info level never leaves the centre).
 *
 * Dedupe is by notice id, persisted across polls and app restarts: a notice
 * is notified at most once in its life, however many polls see it. Read
 * notices are never notified — the operator already saw them in the centre.
 */
object InboxNotificationLogic {

    /** Remembered ids are pruned to the visible window plus a small margin. */
    private const val MAX_REMEMBERED_IDS = 200

    fun plan(items: List<InboxItemDto>, alreadyNotifiedIds: Set<String>): NotificationPlan {
        val fresh = items
            .filter { it.readAt == null && it.id !in alreadyNotifiedIds }
            .filter { it.level == "alert" || it.level == "reminder" }
            .sortedBy { it.createdAt }
        if (fresh.isEmpty()) {
            return NotificationPlan(emptyList(), prune(alreadyNotifiedIds, items, emptySet()))
        }
        val alerts = fresh.filter { it.level == "alert" }
        val reminders = fresh.filter { it.level == "reminder" }
        val posts = mutableListOf<NotificationPost>()
        when {
            alerts.size == 1 -> posts += NotificationPost.AlertSingle(alerts.single())
            alerts.size > 1 -> posts += NotificationPost.AlertGroup(alerts.size, alerts.last(), alerts)
        }
        if (reminders.isNotEmpty()) {
            posts += NotificationPost.ReminderGroup(reminders.size, reminders.last(), reminders)
        }
        return NotificationPlan(
            posts = posts,
            notifiedIds = prune(alreadyNotifiedIds, items, fresh.map { it.id }.toSet()),
        )
    }

    private fun prune(
        previous: Set<String>,
        window: List<InboxItemDto>,
        newlyNotified: Set<String>,
    ): Set<String> {
        val windowIds = window.map { it.id }.toSet()
        val kept = (previous intersect windowIds) union newlyNotified
        if (kept.size <= MAX_REMEMBERED_IDS) return kept
        // Over the cap: the window's own ids matter most (they are the ones
        // a later poll could re-see); older remembered ids fall off.
        val windowKept = kept intersect windowIds
        val rest = (kept - windowKept).take((MAX_REMEMBERED_IDS - windowKept.size).coerceAtLeast(0))
        return windowKept union rest
    }
}
