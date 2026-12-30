package com.rmasolucoes.app.core.security

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle

/** Pure policy of the recovery-code clipboard, unit-tested on the JVM. */
internal object RecoveryCodeClipboardLogic {
    const val LABEL = "Códigos de recuperação"
    const val CLEAR_TIMEOUT_MS = 60_000L

    fun isSensitive(apiLevel: Int): Boolean = apiLevel >= Build.VERSION_CODES.TIRAMISU

    fun shouldClear(primaryLabel: CharSequence?): Boolean =
        primaryLabel != null && primaryLabel.toString() == LABEL
}

/** Copies MFA recovery codes without exposing them in previews and clears them on timeout/close. */
object RecoveryCodeClipboard {

    fun copy(context: Context, codes: List<String>) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
        val clip = ClipData.newPlainText(
            RecoveryCodeClipboardLogic.LABEL,
            codes.joinToString("\n"),
        )
        if (RecoveryCodeClipboardLogic.isSensitive(Build.VERSION.SDK_INT)) {
            clip.description.extras = PersistableBundle().apply {
                putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
            }
        }
        clipboard.setPrimaryClip(clip)
    }

    fun clear(context: Context) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
        if (!RecoveryCodeClipboardLogic.shouldClear(clipboard.primaryClipDescription?.label)) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            clipboard.clearPrimaryClip()
        } else {
            clipboard.setPrimaryClip(ClipData.newPlainText("", ""))
        }
    }
}
