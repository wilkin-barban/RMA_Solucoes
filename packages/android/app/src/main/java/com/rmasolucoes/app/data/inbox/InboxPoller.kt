package com.rmasolucoes.app.data.inbox

import com.rmasolucoes.app.core.network.DashboardGateway
import com.rmasolucoes.app.data.session.SessionManager
import com.rmasolucoes.app.data.session.SessionState
import javax.inject.Inject
import javax.inject.Singleton

/**
 * One poll of the mailbox against the dedupe memory (plan §4: WorkManager
 * every ~15 min, plus a poll when the app opens and after sign-in). The
 * poll itself is pure orchestration over the gateway and the seen store,
 * so the JVM tests drive it with fakes; the Android poster and the worker
 * are thin shells around it.
 */
@Singleton
class InboxPoller @Inject constructor(
    private val gateway: DashboardGateway,
    private val seenStore: NotificationSeenStore,
    private val poster: InboxNotificationPoster,
    private val sessionManager: SessionManager,
) {

    private fun sameActiveSession(accessToken: String): Boolean {
        val active = sessionManager.state.value as? SessionState.Active ?: return false
        return active.session.accessToken == accessToken
    }

    /** @return how many system notifications were posted. */
    suspend fun poll(accessToken: String): Int {
        if (!sameActiveSession(accessToken)) return 0
        val page = gateway.inbox(accessToken, limit = InboxRepository.PAGE_SIZE)
        if (!sameActiveSession(accessToken)) return 0
        val notifiedIds = seenStore.notifiedIds()
        if (!sameActiveSession(accessToken)) return 0
        val plan = InboxNotificationLogic.plan(page.items, notifiedIds)
        val delivered = mutableSetOf<String>()
        var posted = 0
        for (post in plan.posts) {
            if (!sameActiveSession(accessToken)) return posted
            if (poster.post(post)) {
                posted++
                delivered += post.items.map { it.id }
            }
        }
        // A logout while the request or the posts were in flight wins: the
        // ended session must not recreate notifications or repopulate ids.
        if (!sameActiveSession(accessToken)) return posted
        // Ids of posts that could not be delivered stay OUT of the memory:
        // the next poll plans them again instead of losing them silently.
        val postedIds = plan.posts.flatMap { p -> p.items.map { it.id } }.toSet()
        seenStore.saveNotifiedIds((notifiedIds - postedIds) + delivered)
        return posted
    }
}

/**
 * The call sites' entry point (app open, after sign-in, the WorkManager
 * job): resolves a valid token from the live session and polls. Every
 * failure is silence — a poll that cannot run simply posts nothing, and
 * the centre still tells the truth when the operator opens it.
 */
@Singleton
class InboxPollRunner @Inject constructor(
    private val poller: InboxPoller,
    private val sessionManager: SessionManager,
    private val updateManager: com.rmasolucoes.app.data.update.AppUpdateManager,
) {

    suspend fun pollIfPossible() {
        // The §12 background half of the update check rides this same
        // WorkManager cycle: silent, public endpoint, and its outcome is
        // only ever the shared update status (a download in the
        // background, a ready APK) — never a block.
        runCatching { updateManager.backgroundCheck() }
        if (sessionManager.state.value !is SessionState.Active) return
        runCatching {
            poller.poll(sessionManager.validAccessToken())
        }
    }
}
