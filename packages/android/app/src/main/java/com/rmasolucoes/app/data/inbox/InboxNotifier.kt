package com.rmasolucoes.app.data.inbox

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.rmasolucoes.app.MainActivity
import com.rmasolucoes.app.R
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

/**
     * Posts the system notifications a poll decided on (see
     * [InboxNotificationLogic]). Returns false when nothing was posted —
     * above all when the POST_NOTIFICATIONS permission is not granted yet —
     * so the poller does not mark those notices as notified and a later poll
     * can still deliver them once (the first poll runs before the
     * permission answer).
     */
interface InboxNotificationPoster {
    fun post(post: NotificationPost): Boolean
}

/**
 * The Android side of the notice centre's notifications (plan §4, decision
 * 4A — no quiet-hours window): the «Avisos importantes» channel is the only
 * one that sounds and vibrates, and only the alert level uses it; reminders
 * go to the silent «Lembretes» channel; the info level never leaves the
 * centre. Tapping a notification opens the app on the notice centre,
 * focused on that notice when it is a single one.
 */
@Singleton
class AndroidInboxNotifier @Inject constructor(
    @ApplicationContext private val context: Context,
) : InboxNotificationPoster {

    override fun post(post: NotificationPost): Boolean {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
        ensureChannels()
        val manager = NotificationManagerCompat.from(context)
        when (post) {
            is NotificationPost.AlertSingle -> manager.notify(
                notificationIdFor(post.item.id),
                build(
                    channelId = CHANNEL_IMPORTANT,
                    title = post.item.title,
                    text = post.item.message,
                    focusItemId = post.item.id,
                    alerting = true,
                ),
            )

            is NotificationPost.AlertGroup -> manager.notify(
                GROUP_ALERT_ID,
                build(
                    channelId = CHANNEL_IMPORTANT,
                    title = "Novos avisos importantes",
                    text = "${post.count} avisos novos precisam da sua atenção. " +
                        "O mais recente: ${post.latest.title}",
                    focusItemId = null,
                    alerting = true,
                ),
            )

            is NotificationPost.ReminderGroup -> manager.notify(
                GROUP_REMINDER_ID,
                build(
                    channelId = CHANNEL_REMINDERS,
                    title = "Lembretes",
                    text = if (post.count == 1) {
                        post.latest.title
                    } else {
                        "${post.count} lembretes novos no centro de avisos."
                    },
                    focusItemId = if (post.count == 1) post.latest.id else null,
                    alerting = false,
                ),
            )
        }
        return true
    }

    private fun build(
        channelId: String,
        title: String,
        text: String,
        focusItemId: String?,
        alerting: Boolean,
    ): android.app.Notification {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_OPEN_INBOX, true)
            if (focusItemId != null) putExtra(EXTRA_INBOX_ITEM_ID, focusItemId)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            focusItemId?.hashCode() ?: channelId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(context, channelId)
            .setSmallIcon(if (alerting) R.drawable.ic_stat_alert else R.drawable.ic_stat_info)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setCategory(if (alerting) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_REMINDER)
            .setPriority(
                if (alerting) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_LOW,
            )
            .build()
    }

    private fun ensureChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java)
        if (manager.getNotificationChannel(CHANNEL_IMPORTANT) == null) {
            manager.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_IMPORTANT,
                    "Avisos importantes",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Fatura abaixo do total e nova sessão: os únicos avisos que soam."
                    enableVibration(true)
                },
            )
        }
        if (manager.getNotificationChannel(CHANNEL_REMINDERS) == null) {
            manager.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_REMINDERS,
                    "Lembretes",
                    NotificationManager.IMPORTANCE_LOW,
                ).apply {
                    description = "Pendências do dia a dia, sem som: ficam no centro de avisos."
                    setSound(null, null)
                    enableVibration(false)
                },
            )
        }
    }

    companion object {
        const val CHANNEL_IMPORTANT = "avisos_importantes"
        const val CHANNEL_REMINDERS = "lembretes"
        const val EXTRA_INBOX_ITEM_ID = "com.rmasolucoes.app.INBOX_ITEM_ID"

        /** Present on every notification intent: tapping opens the centre. */
        const val EXTRA_OPEN_INBOX = "com.rmasolucoes.app.OPEN_INBOX"

        private const val GROUP_ALERT_ID = 4201
        private const val GROUP_REMINDER_ID = 4202

        /** Stable per-notice id, so a re-post replaces instead of stacking. */
        fun notificationIdFor(itemId: String): Int = 10_000 + (itemId.hashCode() and 0x3FFF_FFFF)
    }
}
