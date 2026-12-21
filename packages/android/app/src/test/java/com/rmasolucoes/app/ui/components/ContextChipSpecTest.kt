package com.rmasolucoes.app.ui.components

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.ui.theme.ClaraBorder
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraInk
import com.rmasolucoes.app.ui.theme.ClaraOutline
import com.rmasolucoes.app.ui.theme.ClaraSurface
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pins the context selector's affordance spec (affordance audit,
 * 21/12/2026): the old bare FilterChips measured ≈1.05:1 selected fill and
 * ≈1.1:1 borders against the Clara background, so the client switch read
 * as a label, not a button. These constants are the fix; if a future
 * restyle weakens them, this test is the tripwire.
 */
class ContextChipSpecTest {

    @Test
    fun `selected chip is the primary indigo with white content`() {
        assertEquals(ClaraIndigo, ContextChipSpec.selectedContainer)
        assertEquals(Color.White, ContextChipSpec.selectedContent)
    }

    @Test
    fun `unselected chip is white with ink text`() {
        assertEquals(ClaraSurface, ContextChipSpec.unselectedContainer)
        assertEquals(ClaraInk, ContextChipSpec.unselectedContent)
    }

    @Test
    fun `unselected border is the visible border, never the decorative outline`() {
        assertEquals(ClaraBorder, ContextChipSpec.unselectedBorder)
        assertNotEquals(ClaraOutline, ContextChipSpec.unselectedBorder)
    }

    @Test
    fun `selected and unselected containers are unmistakably different`() {
        assertNotEquals(ContextChipSpec.selectedContainer, ContextChipSpec.unselectedContainer)
        assertNotEquals(ContextChipSpec.selectedContent, ContextChipSpec.unselectedContent)
    }

    @Test
    fun `chip is at least 40 dp tall with a 48 dp touch target`() {
        assertTrue(ContextChipSpec.chipHeight >= 40.dp)
        assertTrue(ContextChipSpec.touchTarget >= 48.dp)
    }
}
