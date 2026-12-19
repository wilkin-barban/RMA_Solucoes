package com.rmasolucoes.app.data.inbox

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Carries a system notification's tap into the signed-in shell: the
 * activity records which notice to focus, the shell opens the centre on
 * it once the session is active, and the centre highlights it. One-shot:
 * the shell consumes the value so a rotation never re-opens it.
 */
@Singleton
class InboxFocusBus @Inject constructor() {

    private val _focusedItemId = MutableStateFlow<String?>(null)
    val focusedItemId: StateFlow<String?> = _focusedItemId.asStateFlow()

    private val _centreRequested = MutableStateFlow(false)

    /** A grouped notification's tap: open the centre, no single focus. */
    val centreRequested: StateFlow<Boolean> = _centreRequested.asStateFlow()

    fun focus(itemId: String) {
        _focusedItemId.value = itemId
    }

    fun requestCentre() {
        _centreRequested.value = true
    }

    fun consumeCentre() {
        _centreRequested.value = false
    }

    fun consume(): String? {
        val value = _focusedItemId.value
        _focusedItemId.value = null
        return value
    }
}
