package com.rmasolucoes.app.ui.navigation

import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.automirrored.filled.ViewList
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.NavType
import androidx.navigation.navArgument
import com.rmasolucoes.app.data.session.SessionState
import com.rmasolucoes.app.feature.account.AccountScreen
import com.rmasolucoes.app.feature.auth.LockScreen
import com.rmasolucoes.app.feature.auth.LoginScreen
import com.rmasolucoes.app.feature.closings.ClosingsScreen
import com.rmasolucoes.app.feature.clients.ClientDetailScreen
import com.rmasolucoes.app.feature.clients.ClientsScreen
import com.rmasolucoes.app.feature.entries.EntriesScreen
import com.rmasolucoes.app.feature.history.HistoryScreen
import com.rmasolucoes.app.feature.home.DashboardScreen
import com.rmasolucoes.app.feature.inbox.InboxScreen
import com.rmasolucoes.app.feature.mais.MaisScreen
import com.rmasolucoes.app.feature.parts.PartsScreen
import com.rmasolucoes.app.feature.attachments.AttachmentsScreen
import com.rmasolucoes.app.feature.trash.TrashScreen
import com.rmasolucoes.app.feature.parametros.ParametrosScreen
import com.rmasolucoes.app.feature.wizards.ClientWizardScreen
import com.rmasolucoes.app.feature.wizards.ClosingWizardScreen
import com.rmasolucoes.app.feature.wizards.EntryWizardScreen

/** The notice centre hangs off the Dashboard bell, outside the bottom bar. */
const val ROUTE_INBOX: String = "avisos"

/** Minha Conta, reached from «Mais» and from a session notice's deep link. */
const val ROUTE_CONTA: String = "conta"

/** Clientes management (Fase 2, increment 1), reached from «Mais». */
const val ROUTE_CLIENTES: String = "clientes"

/** One client's detail (organization remediation, 21/12/2026): contracts and equipments live here now. */
const val ROUTE_CLIENTE_DETALHE: String = "clientes/{clientId}"

/**
 * Contratos, vigências e equipamentos (Fase 2, increment 2) — the route
 * stopped being a «Mais» destination in the organization remediation
 * (21/12/2026), when the module moved into the client detail; the route
 * itself stays registered as a redirect so any saved state or link
 * that still names it lands on Clientes instead of nowhere.
 */
const val ROUTE_CONTRATOS: String = "contratos"

/** Historico (Fase 2, increment 3), reached from «Mais». */
const val ROUTE_HISTORICO: String = "historico"

/** Lixeira (Fase 2, increment 4), reached from «Mais». */
const val ROUTE_LIXEIRA: String = "lixeira"

/** Feriados (Fase 2, increment 5), reached from «Mais»; renamed from Parâmetros in the remediation. */
const val ROUTE_FERIADOS: String = "feriados"

/** The pre-remediation name of the Feriados route, kept as a redirect for saved state and links. */
const val ROUTE_PARAMETROS: String = "parametros"

/** The Dashboard wizards (organization remediation, 21/12/2026), opened from its create button. */
const val ROUTE_ASSISTENTE_CLIENTE: String = "assistente/cliente"
const val ROUTE_ASSISTENTE_LANCAMENTO: String = "assistente/lancamento"

/** The entry wizard with an optional preselection (contract + month), the notice-centre shape. */
const val ROUTE_ASSISTENTE_LANCAMENTO_ARGS: String =
    "assistente/lancamento?contractId={contractId}&month={month}"
const val ROUTE_ASSISTENTE_FECHAMENTO: String = "assistente/fechamento"

/** Peças of one entry, reached from its Lançamentos row. */
const val ROUTE_PARTS: String =
    "pecas/{entryId}/{clientId}/{entryDate}/{monthClosed}/{readOnly}"

/** Anexos of one entry, reached from its Lançamentos row. */
const val ROUTE_ANEXOS: String =
    "anexos/{entryId}/{entryDate}/{monthClosed}/{readOnly}"

/** Lançamentos with an optional notice-centre deep link (contract + month). */
const val ROUTE_LANCAMENTOS_ARGS: String =
    "lancamentos?contractId={contractId}&month={month}"

/** Fechamento with an optional notice-centre deep link (contract + month). */
const val ROUTE_FECHAMENTO_ARGS: String =
    "fechamento?contractId={contractId}&month={month}"

private val DEEP_LINK_ARGS = listOf(
    navArgument("contractId") {
        type = NavType.StringType
        nullable = true
        defaultValue = null
    },
    navArgument("month") {
        type = NavType.StringType
        nullable = true
        defaultValue = null
    },
)

/** The four bottom destinations of the MVP map (plan §2), in pt-BR. */
enum class TopDestination(
    val route: String,
    val label: String,
    val icon: ImageVector,
) {
    Inicio("inicio", "Início", Icons.Filled.Home),
    Lancamentos("lancamentos", "Lançamentos", Icons.AutoMirrored.Filled.ViewList),
    Fechamento("fechamento", "Fechamento", Icons.AutoMirrored.Filled.ReceiptLong),
    Mais("mais", "Mais", Icons.Filled.MoreHoriz),
}

/**
 * The app root: exactly one gate at a time — loading, the sign-in form, the
 * biometric lock over a saved session, or the signed-in shell with the
 * bottom bar and the MVP route graph.
 */
@Composable
fun CentralNoturnaRoot(
    sessionState: SessionState,
    unlockError: String?,
    isUnlocking: Boolean,
    onUnlockRequest: () -> Unit,
    onUsePassword: () -> Unit,
) {
    when (sessionState) {
        is SessionState.Loading -> Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator()
        }

        is SessionState.SignedOut -> {
            // «Esqueci minha senha» (tras un 429 del login) abre la
            // recuperación pública (vía B) sobre la misma puerta de
            // entrada; al confirmarse, la sesión adoptada cambia el
            // estado a Active y esta pantalla desaparece sola.
            var showRecovery by remember { mutableStateOf(false) }
            if (showRecovery) {
                com.rmasolucoes.app.feature.auth.PasswordRecoveryScreen(
                    onBack = { showRecovery = false },
                )
            } else {
                LoginScreen(onForgotPasswordClick = { showRecovery = true })
            }
        }

        is SessionState.Locked -> LockScreen(
            errorMessage = unlockError,
            isUnlocking = isUnlocking,
            onUnlockClick = onUnlockRequest,
            onUsePasswordClick = onUsePassword,
        )

        is SessionState.Active -> SignedInShell()
    }
}

@Composable
private fun SignedInShell(
    shellViewModel: ShellViewModel = hiltViewModel(),
) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentDestination = backStackEntry?.destination
    val context = LocalContext.current
    val focusItemId by shellViewModel.focusItemId.collectAsStateWithLifecycle()

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        // Granted: poll again right away, so the alerts that arrived before
        // the answer (the first poll could not post without permission) are
        // delivered now instead of at the next background poll.
        if (granted) shellViewModel.onShown()
    }

    // One poll when the shell appears, and the notification permission
    // asked once, in context, now that the operator is signed in (§4).
    LaunchedEffect(Unit) {
        shellViewModel.onShown()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.POST_NOTIFICATIONS,
            ) != PackageManager.PERMISSION_GRANTED &&
            !shellViewModel.notificationPermissionWasAsked()
        ) {
            shellViewModel.markNotificationPermissionAsked()
            permissionLauncher.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    // A system notification's tap: open the centre on its notice.
    LaunchedEffect(focusItemId) {
        if (focusItemId != null) {
            navController.navigate(ROUTE_INBOX)
        }
    }

    // A grouped notification's tap: open the centre, no single focus.
    val centreRequested by shellViewModel.centreRequested.collectAsStateWithLifecycle()
    LaunchedEffect(centreRequested) {
        if (centreRequested) {
            shellViewModel.consumeCentreRequest()
            navController.navigate(ROUTE_INBOX)
        }
    }

    Scaffold(
        bottomBar = {
            NavigationBar {
                TopDestination.entries.forEach { destination ->
                    // The «Mais» tab reads selected across its whole
                    // family (remediation 4); the pure rule lives in
                    // NavLogic, JVM-tested.
                    val selected = NavLogic.isTopSelected(
                        destination.route,
                        currentDestination?.route,
                    )
                    NavigationBarItem(
                        selected = selected,
                        onClick = {
                            if (destination == TopDestination.Mais) {
                                // Tapping «Mais» always lands on its
                                // root: from inside the family it pops
                                // the sub-screen away (the old
                                // save/restore brought it back), and from
                                // another tab it opens a fresh root.
                                val inFamily = NavLogic.isMaisFamily(currentDestination?.route)
                                val atRoot = currentDestination?.route == TopDestination.Mais.route
                                if (inFamily && !atRoot) {
                                    val popped = navController.popBackStack(
                                        TopDestination.Mais.route,
                                        inclusive = false,
                                    )
                                    if (!popped) {
                                        navController.navigate(TopDestination.Mais.route) {
                                            popUpTo(navController.graph.findStartDestination().id) {
                                                saveState = true
                                            }
                                            launchSingleTop = true
                                        }
                                    }
                                } else if (!inFamily) {
                                    navController.navigate(TopDestination.Mais.route) {
                                        popUpTo(navController.graph.findStartDestination().id) {
                                            saveState = true
                                        }
                                        launchSingleTop = true
                                    }
                                }
                            } else {
                                navController.navigate(destination.route) {
                                    popUpTo(navController.graph.findStartDestination().id) {
                                        saveState = true
                                    }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            }
                        },
                        icon = { Icon(destination.icon, contentDescription = null) },
                        label = { Text(destination.label) },
                    )
                }
            }
        },
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = TopDestination.Inicio.route,
            modifier = Modifier.padding(innerPadding),
        ) {
            composable(TopDestination.Inicio.route) {
                DashboardScreen(
                    onOpenInbox = { navController.navigate(ROUTE_INBOX) },
                    onOpenLancamentos = {
                        navController.navigate(TopDestination.Lancamentos.route) {
                            popUpTo(navController.graph.findStartDestination().id) {
                                saveState = true
                            }
                            launchSingleTop = true
                            restoreState = true
                        }
                    },
                    onOpenFechamento = {
                        navController.navigate(TopDestination.Fechamento.route) {
                            popUpTo(navController.graph.findStartDestination().id) {
                                saveState = true
                            }
                            launchSingleTop = true
                            restoreState = true
                        }
                    },
                    onOpenClient = { clientId ->
                        navController.navigate("clientes/$clientId")
                    },
                    onOpenClientWizard = { navController.navigate(ROUTE_ASSISTENTE_CLIENTE) },
                    onOpenEntryWizard = { navController.navigate(ROUTE_ASSISTENTE_LANCAMENTO) },
                    onOpenClosingWizard = { navController.navigate(ROUTE_ASSISTENTE_FECHAMENTO) },
                )
            }
            composable(ROUTE_ASSISTENTE_CLIENTE) {
                ClientWizardScreen(
                    onClose = { navController.popBackStack() },
                    onDone = { navController.popBackStack() },
                )
            }
            composable(
                route = ROUTE_ASSISTENTE_LANCAMENTO_ARGS,
                arguments = DEEP_LINK_ARGS,
            ) { entry ->
                EntryWizardScreen(
                    onClose = { navController.popBackStack() },
                    onDone = { navController.popBackStack() },
                    onOpenClientWizard = { navController.navigate(ROUTE_ASSISTENTE_CLIENTE) },
                    initialContractId = entry.arguments?.getString("contractId"),
                    initialMonth = entry.arguments?.getString("month"),
                )
            }
            composable(ROUTE_ASSISTENTE_FECHAMENTO) {
                ClosingWizardScreen(
                    onClose = { navController.popBackStack() },
                    onDone = { navController.popBackStack() },
                )
            }
            composable(ROUTE_INBOX) {
                val focus = remember { shellViewModel.consumeFocus() }
                InboxScreen(
                    onBack = { navController.popBackStack() },
                    focusItemId = focus,
                    onOpenClosing = { contractId, month ->
                        navController.navigate("fechamento?contractId=$contractId&month=$month") {
                            launchSingleTop = true
                        }
                    },
                    onOpenEntries = { contractId, month ->
                        navController.navigate("lancamentos?contractId=$contractId&month=$month") {
                            launchSingleTop = true
                        }
                    },
                    onOpenAccount = { navController.navigate(ROUTE_CONTA) },
                )
            }
            composable(
                route = ROUTE_LANCAMENTOS_ARGS,
                arguments = DEEP_LINK_ARGS,
            ) { entry ->
                EntriesScreen(
                    deepLinkContractId = entry.arguments?.getString("contractId"),
                    deepLinkMonth = entry.arguments?.getString("month"),
                    onOpenEntryWizard = { contractId, month ->
                        navController.navigate("assistente/lancamento?contractId=$contractId&month=$month")
                    },
                    onOpenParts = { item, clientId, monthClosed, readOnly ->
                        navController.navigate(
                            "pecas/${item.entry.id}/$clientId/${item.entry.date}/$monthClosed/$readOnly",
                        )
                    },
                    onOpenAttachments = { item, monthClosed, readOnly ->
                        navController.navigate(
                            "anexos/${item.entry.id}/${item.entry.date}/$monthClosed/$readOnly",
                        )
                    },
                )
            }
            composable(
                route = ROUTE_PARTS,
                arguments = listOf(
                    navArgument("entryId") { type = NavType.StringType },
                    navArgument("clientId") { type = NavType.StringType },
                    navArgument("entryDate") { type = NavType.StringType },
                    navArgument("monthClosed") { type = NavType.BoolType },
                    navArgument("readOnly") { type = NavType.BoolType },
                ),
            ) {
                PartsScreen(onBack = { navController.popBackStack() })
            }
            composable(
                route = ROUTE_ANEXOS,
                arguments = listOf(
                    navArgument("entryId") { type = NavType.StringType },
                    navArgument("entryDate") { type = NavType.StringType },
                    navArgument("monthClosed") { type = NavType.BoolType },
                    navArgument("readOnly") { type = NavType.BoolType },
                ),
            ) {
                AttachmentsScreen(onBack = { navController.popBackStack() })
            }
            composable(
                route = ROUTE_FECHAMENTO_ARGS,
                arguments = DEEP_LINK_ARGS,
            ) { entry ->
                ClosingsScreen(
                    deepLinkContractId = entry.arguments?.getString("contractId"),
                    deepLinkMonth = entry.arguments?.getString("month"),
                )
            }
            composable(TopDestination.Mais.route) {
                MaisScreen(
                    onOpenAccount = { navController.navigate(ROUTE_CONTA) },
                    onOpenClients = { navController.navigate(ROUTE_CLIENTES) },
                    onOpenHistory = { navController.navigate(ROUTE_HISTORICO) },
                    onOpenTrash = { navController.navigate(ROUTE_LIXEIRA) },
                    onOpenFeriados = { navController.navigate(ROUTE_FERIADOS) },
                )
            }
            composable(ROUTE_CLIENTES) {
                ClientsScreen(
                    onBack = { navController.popBackStack() },
                    onOpenClient = { clientId ->
                        navController.navigate("clientes/$clientId")
                    },
                )
            }
            composable(
                route = ROUTE_CLIENTE_DETALHE,
                arguments = listOf(
                    navArgument("clientId") { type = NavType.StringType },
                ),
            ) { entry ->
                ClientDetailScreen(
                    clientId = entry.arguments?.getString("clientId") ?: "",
                    onBack = { navController.popBackStack() },
                )
            }
            // Redirects of the routes the remediation retired: anything
            // still naming them (saved state, an old link) lands on the
            // module's new home instead of a dead end.
            composable(ROUTE_CONTRATOS) {
                RedirectOnce {
                    navController.navigate(ROUTE_CLIENTES) {
                        popUpTo(ROUTE_CONTRATOS) { inclusive = true }
                    }
                }
            }
            composable(ROUTE_HISTORICO) {
                HistoryScreen(
                    onBack = { navController.popBackStack() },
                    onOpenClosing = { contractId, month ->
                        navController.navigate("fechamento?contractId=$contractId&month=$month") {
                            launchSingleTop = true
                        }
                    },
                )
            }
            composable(ROUTE_LIXEIRA) {
                TrashScreen(onBack = { navController.popBackStack() })
            }
            composable(ROUTE_FERIADOS) {
                ParametrosScreen(onBack = { navController.popBackStack() })
            }
            composable(ROUTE_PARAMETROS) {
                RedirectOnce {
                    navController.navigate(ROUTE_FERIADOS) {
                        popUpTo(ROUTE_PARAMETROS) { inclusive = true }
                    }
                }
            }
            composable(ROUTE_CONTA) {
                AccountScreen(onBack = { navController.popBackStack() })
            }
        }
    }
}

/** A retired route's landing: fire the redirect once and render nothing. */
@Composable
private fun RedirectOnce(onRedirect: () -> Unit) {
    LaunchedEffect(Unit) { onRedirect() }
}
