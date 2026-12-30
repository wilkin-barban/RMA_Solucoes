package com.rmasolucoes.app

import android.os.Build
import android.os.Bundle
import android.view.View
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.runtime.getValue
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.data.inbox.AndroidInboxNotifier
import com.rmasolucoes.app.data.inbox.InboxFocusBus
import com.rmasolucoes.app.ui.navigation.AppRootViewModel
import com.rmasolucoes.app.ui.navigation.CentralNoturnaRoot
import com.rmasolucoes.app.ui.theme.CentralNoturnaTheme
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

/**
 * Single activity. It extends [FragmentActivity] because the biometric
 * prompt requires one; Compose provides the whole UI.
 */
@AndroidEntryPoint
class MainActivity : FragmentActivity() {

    private val rootViewModel: AppRootViewModel by viewModels()

    /** A system notification's tap lands here: which notice to focus. */
    @Inject
    lateinit var inboxFocusBus: InboxFocusBus

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        forwardInboxFocus(intent)
        enableEdgeToEdge()
        if (Build.VERSION.SDK_INT == Build.VERSION_CODES.O) {
            // windowLightNavigationBar is an API 27 theme attribute; API 26
            // gets the same light navigation icons through its platform flag.
            window.decorView.systemUiVisibility =
                window.decorView.systemUiVisibility or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        }
        setContent {
            CentralNoturnaTheme {
                val sessionState by rootViewModel.sessionState.collectAsStateWithLifecycle()
                val unlockError by rootViewModel.unlockError.collectAsStateWithLifecycle()
                val isUnlocking by rootViewModel.isUnlocking.collectAsStateWithLifecycle()
                CentralNoturnaRoot(
                    sessionState = sessionState,
                    unlockError = unlockError,
                    isUnlocking = isUnlocking,
                    onUnlockRequest = { showBiometricPrompt() },
                    onUsePassword = { rootViewModel.onUsePasswordInstead() },
                )
            }
        }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        forwardInboxFocus(intent)
    }

    private fun forwardInboxFocus(intent: android.content.Intent?) {
        if (intent?.getBooleanExtra(AndroidInboxNotifier.EXTRA_OPEN_INBOX, false) == true) {
            inboxFocusBus.requestCentre()
        }
        intent?.getStringExtra(AndroidInboxNotifier.EXTRA_INBOX_ITEM_ID)
            ?.let { inboxFocusBus.focus(it) }
    }

    private fun showBiometricPrompt() {
        val authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG
        val canAuthenticate = BiometricManager.from(this).canAuthenticate(authenticators)
        if (canAuthenticate != BiometricManager.BIOMETRIC_SUCCESS) {
            rootViewModel.onBiometricFailed(
                "A biometria não está disponível neste aparelho. " +
                    "Entre com e-mail e senha para continuar.",
            )
            return
        }
        val prompt = BiometricPrompt(
            this,
            ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    rootViewModel.onBiometricSuccess()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON) {
                        // The prompt's own "Usar senha" button.
                        rootViewModel.onUsePasswordInstead()
                    } else if (errorCode != BiometricPrompt.ERROR_USER_CANCELED) {
                        rootViewModel.onBiometricFailed(
                            "Não foi possível usar a biometria agora. Tente novamente " +
                                "ou entre com e-mail e senha.",
                        )
                    }
                }
            },
        )
        val promptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Central Noturna")
            .setSubtitle("Desbloqueie com sua biometria")
            .setNegativeButtonText("Usar senha")
            .setAllowedAuthenticators(authenticators)
            .build()
        prompt.authenticate(promptInfo)
    }
}
