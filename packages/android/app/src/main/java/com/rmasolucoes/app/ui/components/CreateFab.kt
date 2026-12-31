package com.rmasolucoes.app.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.rmasolucoes.app.ui.theme.ClaraIndigo
import com.rmasolucoes.app.ui.theme.ClaraSurface
import com.rmasolucoes.app.ui.theme.ClaraOnPrimary
import com.rmasolucoes.app.ui.theme.ClaraInk

/** Bottom clearance the scrollable content keeps above the round button. */
val CreateFabClearance: Dp = 84.dp

/**
 * Hosts a screen's content and its [CreateFab] (AV-02, visual audit
 * 31/12/2026). The content viewport stops [CreateFabClearance] above
 * the bottom edge, so the last card action of the first viewport is
 * never covered by the FAB; the host keeps the Clara background in the
 * reserved band and the FAB keeps its usual bottom end placement.
 */
@Composable
fun CreateFabHost(
    actions: List<CreateAction>,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Box(modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Box(
            Modifier
                .fillMaxSize()
                .padding(bottom = if (actions.isEmpty()) 0.dp else CreateFabClearance),
        ) {
            content()
        }
        if (actions.isNotEmpty()) {
            CreateFab(actions = actions)
        }
    }
}

/** One real create action a screen offers through the round button. */
data class CreateAction(
    val label: String,
    val icon: ImageVector,
    val onClick: () -> Unit,
)

/**
 * THE create pattern of the app (Wilkin, 19/12/2026): one round indigo
 * button floating at the bottom end of every screen that can create
 * something. Tapping it dims the screen and unfolds the screen's own real
 * create actions upwards, each a small round button with its label in a
 * white pill; the «+» rotates into a «×». Tapping an action, the «×» or
 * anywhere on the dim closes the menu. Screens with nothing to create do
 * not show the button at all — it is the universal way to create, not a
 * decoration. Host it as the last child of a full-size Box; the collapsed
 * button lets touches through everywhere except on itself.
 */
@Composable
fun CreateFab(
    actions: List<CreateAction>,
    modifier: Modifier = Modifier,
) {
    if (actions.isEmpty()) return
    var expanded by remember { mutableStateOf(false) }

    Box(modifier.fillMaxSize()) {
        if (expanded) {
            Box(
                Modifier
                    .fillMaxSize()
                    // A neutral scrim over the whole screen while the
                    // menu is open: deliberately not a theme surface
                    // (declared in the B-R2 tokenization pass).
                    .background(Color.Black.copy(alpha = 0.35f))
                    .clickable { expanded = false },
            )
        }
        Column(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(20.dp),
            horizontalAlignment = Alignment.End,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            AnimatedVisibility(
                visible = expanded,
                enter = fadeIn() + slideInVertically { it / 2 },
                exit = fadeOut() + slideOutVertically { it / 2 },
            ) {
                Column(
                    horizontalAlignment = Alignment.End,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    actions.forEach { action ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.clickable {
                                expanded = false
                                action.onClick()
                            },
                        ) {
                            Surface(
                                shape = RoundedCornerShape(50),
                                color = ClaraSurface,
                                shadowElevation = 3.dp,
                            ) {
                                Text(
                                    action.label,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = ClaraInk,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                )
                            }
                            // The row above already carries the click and
                            // the label: this round button is its visual half
                            // only. Its semantics are cleared so TalkBack
                            // makes ONE focus stop per action (row + label),
                            // not two for the same tap (Android audit
                            // 2026-12, B-A5); the tap itself still lands on
                            // the button as before.
                            SmallFloatingActionButton(
                                onClick = {
                                    expanded = false
                                    action.onClick()
                                },
                                shape = CircleShape,
                                containerColor = ClaraIndigo,
                                contentColor = ClaraOnPrimary,
                                modifier = Modifier.clearAndSetSemantics {},
                            ) {
                                Icon(action.icon, contentDescription = null)
                            }
                        }
                    }
                }
            }
            FloatingActionButton(
                onClick = { expanded = !expanded },
                shape = CircleShape,
                containerColor = ClaraIndigo,
                contentColor = ClaraOnPrimary,
            ) {
                val rotation by animateFloatAsState(
                    targetValue = if (expanded) 45f else 0f,
                    label = "createFabRotation",
                )
                Icon(
                    Icons.Filled.Add,
                    contentDescription = if (expanded) "Fechar" else "Criar",
                    modifier = Modifier.rotate(rotation),
                )
            }
        }
    }
}
