package com.rmasolucoes.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The sign-in gate on a fresh install (instrumented set of Fase 5, B-A8):
 * with no saved session the app must land on the login form — header,
 * e-mail and password fields, the Entrar action — and the form must accept
 * typing. Nothing is submitted: the only backend a real sign-in may touch
 * is the disposable one and CI has none, so this test proves the gate and
 * the form, never the login itself. Session restore is asynchronous
 * (DataStore), so the test waits for the form instead of assuming it.
 */
@RunWith(AndroidJUnit4::class)
class MainActivityLoginTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun freshInstall_landsOnTheLoginForm() {
        composeRule.waitUntil(timeoutMillis = 15_000) {
            composeRule.onAllNodesWithText("E-mail").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Central Noturna").assertIsDisplayed()
        composeRule.onNodeWithText("Use o mesmo e-mail e senha do painel web.").assertIsDisplayed()
        composeRule.onNodeWithText("E-mail").assertIsDisplayed()
        composeRule.onNodeWithText("Senha").assertIsDisplayed()
        assertTrue(
            composeRule.onAllNodesWithText("Entrar").fetchSemanticsNodes().isNotEmpty(),
        )
        // The form is alive: typing reaches the field. No submit anywhere.
        composeRule.onNodeWithText("E-mail").performTextInput("operador@example.com")
    }
}
