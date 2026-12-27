package com.rmasolucoes.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.rmasolucoes.app.data.session.SessionState
import com.rmasolucoes.app.ui.navigation.CentralNoturnaRoot
import com.rmasolucoes.app.ui.theme.CentralNoturnaTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The app-lock gate (instrumented set of Fase 5, B-A8): with the root in
 * the Locked state the operator sees the biometric unlock and the password
 * escape, and each tap reaches its callback. Rendered through the real
 * root composable; the unlock itself (a seeded encrypted session, the
 * Keystore and the server rotation) stays covered by the JVM suite and by
 * the emulator passes of the releases, not by CI.
 */
@RunWith(AndroidJUnit4::class)
class LockGateTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun lockedRoot_showsTheGateAndRoutesBothActions() {
        var unlockRequests = 0
        var passwordRequests = 0
        composeRule.setContent {
            CentralNoturnaTheme {
                CentralNoturnaRoot(
                    sessionState = SessionState.Locked,
                    unlockError = null,
                    isUnlocking = false,
                    onUnlockRequest = { unlockRequests++ },
                    onUsePassword = { passwordRequests++ },
                )
            }
        }
        // Same cold-emulator guard as CreateFabTest: wait for the
        // composition to register before the first assertion.
        composeRule.waitUntil(timeoutMillis = 10_000) {
            composeRule.onAllNodesWithText("Bem-vindo de volta")
                .fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Bem-vindo de volta").assertIsDisplayed()
        composeRule.onNodeWithText("Desbloquear com biometria")
            .assertIsDisplayed()
            .performClick()
        composeRule.onNodeWithText("Entrar com e-mail e senha")
            .assertIsDisplayed()
            .performClick()
        assertEquals(1, unlockRequests)
        assertEquals(1, passwordRequests)
    }

    @Test
    fun lockedRoot_showsAnUnlockError() {
        composeRule.setContent {
            CentralNoturnaTheme {
                CentralNoturnaRoot(
                    sessionState = SessionState.Locked,
                    unlockError = "A biometria não está disponível neste aparelho.",
                    isUnlocking = false,
                    onUnlockRequest = {},
                    onUsePassword = {},
                )
            }
        }
        composeRule.waitUntil(timeoutMillis = 10_000) {
            composeRule.onAllNodesWithText("Não foi possível desbloquear")
                .fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Não foi possível desbloquear").assertIsDisplayed()
    }
}
