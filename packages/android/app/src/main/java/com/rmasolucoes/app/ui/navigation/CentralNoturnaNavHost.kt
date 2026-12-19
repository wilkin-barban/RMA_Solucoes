package com.rmasolucoes.app.ui.navigation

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
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavDestination.Companion.hierarchy
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.NavType
import androidx.navigation.navArgument
import com.rmasolucoes.app.data.session.SessionState
import com.rmasolucoes.app.feature.auth.LockScreen
import com.rmasolucoes.app.feature.auth.LoginScreen
import com.rmasolucoes.app.feature.entries.EntriesScreen
import com.rmasolucoes.app.feature.home.DashboardScreen
import com.rmasolucoes.app.feature.inbox.InboxScreen
import com.rmasolucoes.app.feature.parts.PartsScreen
import com.rmasolucoes.app.feature.placeholder.PlaceholderScreen

/** The notice centre hangs off the Dashboard bell, outside the bottom bar. */
const val ROUTE_INBOX: String = "avisos"

/** Peças of one entry, reached from its Lançamentos row. */
const val ROUTE_PARTS: String =
    "pecas/{entryId}/{clientId}/{entryDate}/{monthClosed}/{readOnly}"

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
private fun SignedInShell() {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentDestination = backStackEntry?.destination

    Scaffold(
        bottomBar = {
            NavigationBar {
                TopDestination.entries.forEach { destination ->
                    val selected = currentDestination?.hierarchy
                        ?.any { it.route == destination.route } == true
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
                InboxScreen(onBack = { navController.popBackStack() })
            }
            composable(TopDestination.Lancamentos.route) {
                EntriesScreen(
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
            composable(TopDestination.Fechamento.route) {
                PlaceholderScreen(
                    title = "Fechamento",
                    description = "O ciclo completo do mês, do rascunho ao pagamento com o " +
                        "PDF do servidor, chega em um passo seguinte da Fase 1.",
                )
            }
            composable(TopDestination.Mais.route) {
                PlaceholderScreen(
                    title = "Mais",
                    description = "Clientes, Histórico, Parâmetros, Lixeira, Minha Conta e o " +
                        "centro de avisos entram nos próximos passos da Fase 1 e da Fase 2.",
                )
            }
        }
    }
}
