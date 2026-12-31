package com.rmasolucoes.app

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.rmasolucoes.app.ui.components.ContextChips
import com.rmasolucoes.app.ui.theme.CentralNoturnaTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ContextChipsTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun initiallySelectedChipBeyondTheFirstViewportIsVisibleOnFirstComposition() {
        val first = "Abono 2 visitas · desde 08/2026 · R$ 450,00/mês"
        val second = "Mensal fixo · 1 visita · desde 10/2026 · R$ 1.500,00/mês"
        val third = "Mensal fixo · 2 visitas · desde 12/2026 · R$ 1.800,00/mês"
        val items = listOf(
            "first" to first,
            "second" to second,
            "third" to third,
        )
        composeRule.setContent {
            CentralNoturnaTheme {
                Column {
                    ContextChips(
                        label = "Contrato",
                        items = items,
                        isSelected = { it.first == "third" },
                        onSelect = {},
                        itemLabel = { it.second },
                        itemKey = { it.first },
                    )
                }
            }
        }
        composeRule.waitUntil(timeoutMillis = 10_000) {
            composeRule.onAllNodesWithText(third).fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText(third).assertIsDisplayed()
    }

    @Test
    fun selectedContractChipIsRevealedAfterRecomposition() {
        val abono = "Abono 2 visitas · desde 12/2026 · R$ 450,00/mês"
        val fixo = "Mensal fixo · 1 visita · desde 12/2026 · R$ 600,00/mês"
        val items = listOf("abono" to abono, "fixo" to fixo)
        composeRule.setContent {
            CentralNoturnaTheme {
                var selected by remember { mutableStateOf("abono") }
                Column {
                    ContextChips(
                        label = "Contrato",
                        items = items,
                        isSelected = { it.first == selected },
                        onSelect = { selected = it.first },
                        itemLabel = { it.second },
                        itemKey = { it.first },
                    )
                    Button(onClick = { selected = "fixo" }) { Text("Selecionar fixo") }
                    Button(onClick = { selected = "abono" }) { Text("Selecionar abono") }
                }
            }
        }
        composeRule.waitUntil(timeoutMillis = 10_000) {
            composeRule.onAllNodesWithText("Selecionar fixo").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Selecionar fixo").performClick()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            composeRule.onAllNodesWithText(fixo).fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText(fixo).assertIsDisplayed()
    }
}
