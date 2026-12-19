package com.rmasolucoes.app.ui.navigation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.rmasolucoes.app.data.inbox.InboxFocusBus
import com.rmasolucoes.app.data.inbox.InboxPollRunner
import com.rmasolucoes.app.data.inbox.NotificationPermissionStore
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * The signed-in shell's small jobs (Fase 1, increment 6): one mailbox poll
 * when the shell appears (the WorkManager job covers the background), the
 * notification permission asked once, in context, after sign-in, and the
 * focus a system notification's tap asked for.
 */
@HiltViewModel
class ShellViewModel @Inject constructor(
    private val pollRunner: InboxPollRunner,
    private val focusBus: InboxFocusBus,
    private val permissionStore: NotificationPermissionStore,
) : ViewModel() {

    val focusItemId: StateFlow<String?> = focusBus.focusedItemId

    val centreRequested: StateFlow<Boolean> = focusBus.centreRequested

    fun consumeCentreRequest() = focusBus.consumeCentre()

    fun onShown() {
        viewModelScope.launch { pollRunner.pollIfPossible() }
    }

    /** One-shot: the notice id a notification tap wants the centre to show. */
    fun consumeFocus(): String? = focusBus.consume()

    suspend fun notificationPermissionWasAsked(): Boolean = permissionStore.wasAsked()

    fun markNotificationPermissionAsked() {
        viewModelScope.launch { permissionStore.markAsked() }
    }
}
