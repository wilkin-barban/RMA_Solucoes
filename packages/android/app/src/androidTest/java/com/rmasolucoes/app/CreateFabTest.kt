package com.rmasolucoes.app

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.rmasolucoes.app.ui.components.CreateAction
import com.rmasolucoes.app.ui.components.CreateFab
import com.rmasolucoes.app.ui.theme.CentralNoturnaTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The universal create button (instrumented set of Fase 5, B-A8): collapsed
 * it is the round "Criar" button; tapping it unfolds the screen's actions,
 * and tapping an action fires it exactly once and closes the menu behind
 * it. A screen with nothing to create renders no button at all.
 */
@RunWith(AndroidJUnit4::class)
class CreateFabTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun fab_expandsFiresTheActionOnceAndCollapses() {
        var clicks = 0
        composeRule.setContent {
            CentralNoturnaTheme {
                CreateFab(
                    actions = listOf(
                        CreateAction(
                            label = "Novo lançamento",
                            icon = Icons.Filled.Add,
                            onClick = { clicks++ },
                        ),
                    ),
                )
            }
        }
        // The first run of this set in CI failed here with "No compose
        // hierarchies found": on a cold emulator the composition can
        // register after setContent returns, so wait for the hierarchy
        // instead of assuming it is already there.
        composeRule.waitUntil(timeoutMillis = 10_000) {
            composeRule.onAllNodesWithContentDescription("Criar")
                .fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithContentDescription("Criar")
            .assertIsDisplayed()
            .performClick()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            composeRule.onAllNodesWithText("Novo lançamento")
                .fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Novo lançamento")
            .assertIsDisplayed()
            .performClick()
        assertEquals(1, clicks)
        // The menu closed behind the action: the button offers "Criar" again.
        composeRule.onNodeWithContentDescription("Criar").assertExists()
    }

    @Test
    fun fab_withoutActions_rendersNoButton() {
        composeRule.setContent {
            CentralNoturnaTheme {
                CreateFab(actions = emptyList())
            }
        }
        composeRule.onNodeWithContentDescription("Criar").assertDoesNotExist()
    }
}
