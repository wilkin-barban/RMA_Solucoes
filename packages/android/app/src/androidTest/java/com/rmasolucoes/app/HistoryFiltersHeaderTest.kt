package com.rmasolucoes.app

import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.rmasolucoes.app.feature.history.HistoryFiltersHeader
import com.rmasolucoes.app.ui.theme.CentralNoturnaTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class HistoryFiltersHeaderTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun filtersHeaderMeetsTheMinimumTouchTargetAndToggles() {
        var toggles = 0
        composeRule.setContent {
            CentralNoturnaTheme {
                HistoryFiltersHeader(
                    expanded = false,
                    hasActiveFilters = false,
                    onToggle = { toggles++ },
                )
            }
        }
        composeRule.onNodeWithText("Filtros")
            .assertIsDisplayed()
            .assertHeightIsAtLeast(48.dp)
            .performClick()
        assertEquals(1, toggles)
    }
}
