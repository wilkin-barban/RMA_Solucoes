package com.rmasolucoes.app.ui.components

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.ui.theme.ClaraBackground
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

    // F-02 (1.2.1 live battery, 22/12/2026): the same spec now styles the
    // form and filter chips through ClaraFilterChip, not only the context
    // selector. These ratios are the measurable floor of that spec: if a
    // future restyle fades the border back towards the decorative outline
    // or pales the ink, the chips go back to reading as labels.

    private fun luminance(color: Color): Double {
        fun channel(value: Float): Double {
            val v = value.toDouble()
            return if (v <= 0.03928) v / 12.92 else Math.pow((v + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(color.red) + 0.7152 * channel(color.green) + 0.0722 * channel(color.blue)
    }

    private fun contrast(a: Color, b: Color): Double {
        val (lighter, darker) = if (luminance(a) >= luminance(b)) a to b else b to a
        return (luminance(lighter) + 0.05) / (luminance(darker) + 0.05)
    }

    @Test
    fun `unselected border reads against the clara background`() {
        assertTrue(contrast(ContextChipSpec.unselectedBorder, ClaraBackground) >= 1.4)
        assertTrue(
            contrast(ContextChipSpec.unselectedBorder, ClaraBackground) >
                contrast(ClaraOutline, ClaraBackground) + 0.3,
        )
    }

    @Test
    fun `chip texts read against their own containers`() {
        assertTrue(contrast(ContextChipSpec.unselectedContent, ContextChipSpec.unselectedContainer) >= 7.0)
        assertTrue(contrast(ContextChipSpec.selectedContent, ContextChipSpec.selectedContainer) >= 4.5)
    }
}
