package com.rmasolucoes.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.ui.theme.ClaraBorder
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraOnPrimary
import com.rmasolucoes.app.ui.theme.ClaraInk
import com.rmasolucoes.app.ui.theme.ClaraSurface
import kotlinx.coroutines.flow.first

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
    val selectedContent: Color = ClaraOnPrimary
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
    ClaraFilterChip(
        selected = selected,
        onClick = onClick,
        modifier = modifier,
        enabled = enabled,
        label = label,
    )
}

/**
 * The chip of forms and filter bars, with the context selector's
 * affordance spec (F-02 of the 1.2.1 live battery, 22/12/2026): the bare
 * Material FilterChips in forms — equipment, contract type, attendance,
 * holiday scope, history filters — kept the low-contrast default
 * (unselected border \u22481.1:1, pale label) that 1.1.1 had already fixed
 * for the context chips, so the same choice read strong in one screen
 * and weak in another. One spec, one component: [ContextChipSpec]
 * applied through here, so a selected chip is the filled primary with a
 * check and an unselected one is white with the visible border and ink
 * text everywhere. Only the look is shared; each caller's behaviour is
 * untouched.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClaraFilterChip(
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    label: String,
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        enabled = enabled,
        // Remediation round 2 (22/12/2026): the label is rendered here, on one
        // line, so no caller can ever split a word across two lines again —
        // the «Outro/s» of the equipment form. A chip that does not fit wraps
        // whole (FlowRow) or scrolls; it never breaks its own text.
        label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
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
 *
 * When the row overflows, the next chip peeks in cut at the right edge
 * under a fade into the background, and a «deslize para ver mais ›» hint
 * sits under the row (organization remediation, 21/12/2026 — the approved
 * mockups): the operator sees there is more to slide to before touching
 * anything. Both signs follow the scroll state: once the end is reached
 * they are gone.
 */
@Composable
fun <T> ContextChips(
    label: String,
    items: List<T>,
    isSelected: (T) -> Boolean,
    onSelect: (T) -> Unit,
    itemLabel: (T) -> String,
    itemKey: (T) -> Any,
    modifier: Modifier = Modifier,
) {
    val listState = rememberLazyListState()
    val density = LocalDensity.current
    val selectedIndex = items.indexOfFirst(isSelected)
    val selectedKey = if (selectedIndex >= 0) itemKey(items[selectedIndex]) else null
    LaunchedEffect(items, selectedIndex, selectedKey) {
        if (selectedIndex < 0) return@LaunchedEffect
        // The first composition starts before LazyRow has measured, so
        // layoutInfo.viewportEndOffset is still 0 and every item reads as
        // off-screen. Wait for the first real layout before deciding, or
        // the selected chip (AV-01, visual audit 31/12/2026) stays hidden
        // until the operator swipes the row.
        val layout = snapshotFlow { listState.layoutInfo }
            .first { info -> info.totalItemsCount > 0 && info.viewportEndOffset > 0 }
        val fadeWidth = with(density) { 44.dp.toPx() }.toInt()
        val fullyVisible = layout.visibleItemsInfo.any { info ->
            info.index == selectedIndex &&
                info.offset >= 0 &&
                info.offset + info.size <= layout.viewportEndOffset - fadeWidth
        }
        if (!fullyVisible) listState.animateScrollToItem(selectedIndex)
    }
    Column(modifier = modifier) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(Modifier.height(6.dp))
        Box {
            LazyRow(
                state = listState,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                itemsIndexed(items, key = { _, item -> itemKey(item) }) { _, item ->
                    ContextChip(
                        selected = isSelected(item),
                        onClick = { onSelect(item) },
                        label = itemLabel(item),
                    )
                }
            }
            if (listState.canScrollForward) {
                Box(
                    modifier = Modifier
                        .align(Alignment.CenterEnd)
                        .size(width = 44.dp, height = ContextChipSpec.chipHeight)
                        .background(
                            brush = Brush.horizontalGradient(
                                colors = listOf(
                                    Color.Transparent,
                                    MaterialTheme.colorScheme.background,
                                ),
                            ),
                        ),
                )
            }
        }
        if (listState.canScrollForward) {
            Text(
                text = "deslize para ver mais ›",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.End,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 2.dp),
            )
        }
    }
}

/**
 * A set of selectable filter chips that wraps onto as many rows as it
 * needs (AV-03, visual audit 31/12/2026). The old horizontal rows hid
 * months and contract labels past the right edge with no complete
 * affordance; wrapping keeps every option visible at once.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> SelectableChipFlow(
    items: List<T>,
    isSelected: (T) -> Boolean,
    onSelect: (T) -> Unit,
    itemLabel: (T) -> String,
    modifier: Modifier = Modifier,
) {
    FlowRow(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items.forEach { item ->
            ClaraFilterChip(
                selected = isSelected(item),
                onClick = { onSelect(item) },
                label = itemLabel(item),
            )
        }
    }
}

/**
 * The month navigation row of Lançamentos and Fechamento (organization
 * remediation, 21/12/2026): the «Anterior»/«Próximo» buttons keep their
 * label on one line — the old SpaceBetween row let «Próximo» wrap in
 * two — and the month owns the middle with its own weight, centred.
 */
@Composable
fun MonthNavRow(
    monthLabel: String,
    onPrevious: () -> Unit,
    onNext: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        OutlinedButton(
            onClick = onPrevious,
            contentPadding = PaddingValues(horizontal = 12.dp),
        ) {
            Text("‹ Anterior", maxLines = 1, softWrap = false)
        }
        Text(
            text = monthLabel,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
            maxLines = 1,
            modifier = Modifier.weight(1f),
        )
        OutlinedButton(
            onClick = onNext,
            contentPadding = PaddingValues(horizontal = 12.dp),
        ) {
            Text("Próximo ›", maxLines = 1, softWrap = false)
        }
    }
}

/**
 * The single-contract band (organization remediation, 21/12/2026): when
 * the client has exactly one contract there is nothing to choose, so
 * instead of a one-chip selector the contract stays identified in a
 * quiet, non-interactive band — «Abono · contrato único» on the left and
 * the current vigência's start on the right, when one covers the month.
 */
@Composable
fun SingleContractBand(
    contractTypeLabel: String,
    vigenteDesdeLabel: String?,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier) {
        Text(
            text = "Contrato",
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(Modifier.height(6.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
                    shape = RoundedCornerShape(14.dp),
                )
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "$contractTypeLabel · contrato único",
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                color = ClaraIndigo,
                modifier = Modifier.weight(1f),
            )
            if (vigenteDesdeLabel != null) {
                Text(
                    text = "vigente desde $vigenteDesdeLabel",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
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
