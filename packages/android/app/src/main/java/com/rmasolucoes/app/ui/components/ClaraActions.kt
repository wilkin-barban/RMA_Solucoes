package com.rmasolucoes.app.ui.components

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.ui.theme.ClaraBorder
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraInk
import com.rmasolucoes.app.ui.theme.ClaraSurface

/**
 * Shared action controls with real affordance (affordance audit,
 * 21/12/2026). The audit measured the old controls against the Clara
 * background and found them reading as plain text: the selected context
 * chip's fill sat ≈1.05:1 from the background, unselected borders ≈1.1:1,
 * and card actions were bare [androidx.compose.material3.TextButton]s.
 * Everything the operator can tap must LOOK tappable before it is touched;
 * the controls in this file are the house answer, shared by every screen
 * instead of re-styled per screen.
 */

/**
 * The context (client / contract) selector spec: the selected chip is the
 * primary indigo filled white with an explicit check, the unselected one is
 * a white chip with a visible border and ink text. Kept as plain constants
 * so the JVM tests can pin them (ContextChipSpecTest).
 */
object ContextChipSpec {
    val selectedContainer: Color = ClaraIndigo
    val selectedContent: Color = Color.White
    val unselectedContainer: Color = ClaraSurface
    val unselectedContent: Color = ClaraInk
    val unselectedBorder: Color = ClaraBorder
    val borderWidth: Dp = 1.dp

    /** Visual height of a context chip (Material's default chip is 32 dp). */
    val chipHeight: Dp = 40.dp

    /** Touch target the chip's interactive area must never fall below. */
    val touchTarget: Dp = 48.dp
}

/**
 * One chip of the context selector. Selected = filled primary with a check;
 * unselected = white with the visible border. The label always comes from
 * the caller, so no text changes ride along with the styling.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContextChip(
    selected: Boolean,
    onClick: () -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        enabled = enabled,
        label = { Text(label) },
        leadingIcon = if (selected) {
            {
                Icon(
                    imageVector = Icons.Filled.Check,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
            }
        } else {
            null
        },
        colors = FilterChipDefaults.filterChipColors(
            containerColor = ContextChipSpec.unselectedContainer,
            labelColor = ContextChipSpec.unselectedContent,
            selectedContainerColor = ContextChipSpec.selectedContainer,
            selectedLabelColor = ContextChipSpec.selectedContent,
            selectedLeadingIconColor = ContextChipSpec.selectedContent,
        ),
        border = FilterChipDefaults.filterChipBorder(
            enabled = enabled,
            selected = selected,
            borderColor = ContextChipSpec.unselectedBorder,
            selectedBorderColor = ContextChipSpec.selectedContainer,
            borderWidth = ContextChipSpec.borderWidth,
            selectedBorderWidth = ContextChipSpec.borderWidth,
        ),
        modifier = modifier.heightIn(min = ContextChipSpec.chipHeight),
    )
}

/**
 * The shared context selector: a «Cliente» (or «Contrato») label over a
 * horizontally scrolling row of [ContextChip]s, so switching client reads
 * as an action at a glance in Lançamentos, Fechamento and Contratos e
 * equipamentos alike.
 */
@Composable
fun <T> ContextChips(
    label: String,
    items: List<T>,
    isSelected: (T) -> Boolean,
    onSelect: (T) -> Unit,
    itemLabel: (T) -> String,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(Modifier.height(6.dp))
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items.forEach { item ->
                ContextChip(
                    selected = isSelected(item),
                    onClick = { onSelect(item) },
                    label = itemLabel(item),
                )
            }
        }
    }
}

/**
 * A card's action as a real button: a soft tonal container instead of bare
 * text, so «Editar», «Vigências», «Resumo para WhatsApp»… read as tappable
 * on the white cards.
 */
@Composable
fun CardActionButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) {
    FilledTonalButton(
        onClick = onClick,
        modifier = modifier,
        enabled = enabled,
        content = content,
    )
}

/** The destructive twin of [CardActionButton]: red on the soft error container. */
@Composable
fun CardDangerActionButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) {
    FilledTonalButton(
        onClick = onClick,
        modifier = modifier,
        enabled = enabled,
        colors = ButtonDefaults.filledTonalButtonColors(
            containerColor = MaterialTheme.colorScheme.errorContainer,
            contentColor = MaterialTheme.colorScheme.error,
        ),
        content = content,
    )
}
