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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavDestination.Companion.hierarchy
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
import com.rmasolucoes.app.feature.clients.ClientsScreen
import com.rmasolucoes.app.feature.contracts.ContractsScreen
import com.rmasolucoes.app.feature.entries.EntriesScreen
import com.rmasolucoes.app.feature.history.HistoryScreen
import com.rmasolucoes.app.feature.home.DashboardScreen
import com.rmasolucoes.app.feature.inbox.InboxScreen
import com.rmasolucoes.app.feature.mais.MaisScreen
import com.rmasolucoes.app.feature.parts.PartsScreen
import com.rmasolucoes.app.feature.trash.TrashScreen
import com.rmasolucoes.app.feature.parametros.ParametrosScreen

/** The notice centre hangs off the Dashboard bell, outside the bottom bar. */
const val ROUTE_INBOX: String = "avisos"

/** Minha Conta, reached from «Mais» and from a session notice's deep link. */
const val ROUTE_CONTA: String = "conta"

/** Clientes management (Fase 2, increment 1), reached from «Mais». */
const val ROUTE_CLIENTES: String = "clientes"

/** Contratos, vigências e equipamentos (Fase 2, increment 2), reached from «Mais». */
const val ROUTE_CONTRATOS: String = "contratos"

/** Historico (Fase 2, increment 3), reached from «Mais». */
const val ROUTE_HISTORICO: String = "historico"

/** Lixeira (Fase 2, increment 4), reached from «Mais». */
const val ROUTE_LIXEIRA: String = "lixeira"

/** Parâmetros — Feriados (Fase 2, increment 5), reached from «Mais». */
const val ROUTE_PARAMETROS: String = "parametros"

/** Peças of one entry, reached from its Lançamentos row. */
const val ROUTE_PARTS: String =
    "pecas/{entryId}/{clientId}/{entryDate}/{monthClosed}/{readOnly}"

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

        is SessionState.SignedOut -> LoginScreen()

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
                    val selected = currentDestination?.hierarchy
                        ?.any {
                            it.route == destination.route ||
                                it.route?.startsWith(destination.route + "?") == true
                        } == true
                    NavigationBarItem(
                        selected = selected,
                        onClick = {
                            navController.navigate(destination.route) {
                                popUpTo(navController.graph.findStartDestination().id) {
                                    saveState = true
                                }
                                launchSingleTop = true
                                restoreState = true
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
                    onOpenParts = { item, clientId, monthClosed, readOnly ->
                        navController.navigate(
                            "pecas/${item.entry.id}/$clientId/${item.entry.date}/$monthClosed/$readOnly",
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
                    onOpenContracts = { navController.navigate(ROUTE_CONTRATOS) },
                    onOpenHistory = { navController.navigate(ROUTE_HISTORICO) },
                    onOpenTrash = { navController.navigate(ROUTE_LIXEIRA) },
                    onOpenParametros = { navController.navigate(ROUTE_PARAMETROS) },
                )
            }
            composable(ROUTE_CLIENTES) {
                ClientsScreen(onBack = { navController.popBackStack() })
            }
            composable(ROUTE_CONTRATOS) {
                ContractsScreen(onBack = { navController.popBackStack() })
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
            composable(ROUTE_PARAMETROS) {
                ParametrosScreen(onBack = { navController.popBackStack() })
            }
            composable(ROUTE_CONTA) {
                AccountScreen(onBack = { navController.popBackStack() })
            }
        }
    }
}
