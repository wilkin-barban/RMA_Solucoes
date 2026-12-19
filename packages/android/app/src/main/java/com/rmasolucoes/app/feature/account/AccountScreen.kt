package com.rmasolucoes.app.feature.account

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.SessionDto
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertKind

/**
 * Minha Conta (Fase 1, increment 6), the MVP minimum: the operator, their
 * live sessions by application with remote revoke, the password change,
 * the biometric gate switch, the installed version and sign-out. There is
 * nothing to create on this screen, so there is no create button — the
 * universal create pattern only lives where something is created.
 */
@Composable
fun AccountScreen(
    onBack: () -> Unit,
    viewModel: AccountViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { viewModel.load() }
    LaunchedEffect(state.notice) {
        if (state.notice != null) {
            kotlinx.coroutines.delay(5000)
            viewModel.consumeNotice()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(horizontal = 20.dp, vertical = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
            }
            Text(
                text = "Minha Conta",
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.weight(1f),
            )
        }
        Spacer(Modifier.height(8.dp))

        when {
            state.isLoading -> Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.padding(vertical = 24.dp),
            ) {
                CircularProgressIndicator(strokeWidth = 2.5.dp)
                Text("Carregando sua conta…", style = MaterialTheme.typography.bodyMedium)
            }

            state.errorMessage != null && state.me == null -> Column {
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível carregar"),
                )
                Spacer(Modifier.height(10.dp))
                OutlinedButton(onClick = viewModel::load) { Text("Tentar novamente") }
            }

            else -> Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                // Who is signed in.
                Card(
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            text = state.me?.name ?: "",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = state.me?.email ?: "",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            text = if (state.me?.mfaEnabled == true) {
                                "Verificação em duas etapas ativa"
                            } else {
                                "Verificação em duas etapas não ativa"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                state.notice?.let { notice ->
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(notice, title = "Pronto"),
                        kind = AppAlertKind.SUCCESS,
                    )
                }
                state.actionError?.let { message ->
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(message, title = "Não foi possível concluir"),
                    )
                }
                state.partialRevokeMessage?.let { message ->
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(
                            message,
                            title = "Sessão encerrada com um aviso",
                        ),
                        kind = AppAlertKind.WARNING,
                        onDismiss = viewModel::dismissPartialRevokeMessage,
                    )
                }

                // Live sessions, by application (Fase 0.2).
                Text(
                    text = "Sessões ativas",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                state.sessions.forEach { session ->
                    SessionCard(
                        session = session,
                        onRevoke = { viewModel.requestRevoke(session) },
                    )
                }
                if (state.sessions.isEmpty()) {
                    Text(
                        text = "Nenhuma sessão ativa encontrada.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                // The biometric gate on this device.
                Card(
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                text = "Desbloqueio por biometria",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                text = "Ao abrir o app, a sessão salva pede sua biometria. " +
                                    "A mudança vale a partir da próxima abertura.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Switch(
                            checked = state.biometricEnabled,
                            onCheckedChange = viewModel::setBiometricEnabled,
                        )
                    }
                }

                OutlinedButton(
                    onClick = viewModel::openPasswordForm,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Alterar senha")
                }

                // About: the installed version and its update check.
                Card(
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            text = "Sobre o app",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                        )
                        Spacer(Modifier.height(4.dp))
                        // The label names the package that is really
                        // installed (audit H-10), read from the package
                        // manager — not a build-time constant, which can
                        // disagree with the package right after an update.
                        val installedLabel = installedVersionLabel()
                        Text(
                            text = "Central Noturna · versão $installedLabel",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        if (state.updateStatus == com.rmasolucoes.app.core.update.UpdateStatus.None) {
                            Text(
                                text = "Nenhuma atualização anunciada para este aparelho.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }

                // The §12 update state lives here too (increment 7): the
                // same shared card as the Dashboard, with the persistent
                // Instalar action when the verified APK is waiting.
                if (state.updateStatus != com.rmasolucoes.app.core.update.UpdateStatus.None) {
                    Spacer(Modifier.height(12.dp))
                    val accountContext = androidx.compose.ui.platform.LocalContext.current
                    com.rmasolucoes.app.ui.components.UpdateStatusCard(
                        status = state.updateStatus,
                        onDismiss = viewModel::dismissUpdate,
                        onStartDownload = viewModel::startUpdateDownload,
                        onRetry = viewModel::retryUpdate,
                        onInstall = {
                            com.rmasolucoes.app.ui.components.launchUpdateInstall(
                                accountContext, viewModel.updateManager,
                            )
                        },
                    )
                }

                Button(
                    onClick = viewModel::logout,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Sair da conta")
                }
                Spacer(Modifier.height(8.dp))
            }
        }
    }

    state.pendingRevoke?.let { session ->
        AlertDialog(
            onDismissRequest = viewModel::dismissRevoke,
            title = { Text("Encerrar esta sessão?") },
            text = {
                Text(
                    text = if (session.current) {
                        "Esta é a sessão deste aparelho. Ao encerrá-la, você sai da conta " +
                            "aqui e precisa entrar novamente."
                    } else {
                        // The parenthetical names the origin only when the
                        // title is a device name; when the title already IS
                        // the origin label it would just repeat it.
                        val title = AccountPresentation.sessionTitle(session)
                        val origin = AccountPresentation.originLabel(session)
                        if (title == origin) {
                            "A sessão de $title será encerrada e não poderá mais ser renovada."
                        } else {
                            "A sessão de $title ($origin) será encerrada e " +
                                "não poderá mais ser renovada."
                        }
                    },
                    style = MaterialTheme.typography.bodyMedium,
                )
            },
            confirmButton = {
                TextButton(onClick = viewModel::confirmRevoke) { Text("Encerrar sessão") }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissRevoke) { Text("Voltar") }
            },
        )
    }

    if (state.showPasswordForm) {
        PasswordDialog(
            isSaving = state.isChangingPassword,
            errorMessage = state.passwordError,
            onDismiss = viewModel::closePasswordForm,
            onConfirm = viewModel::changePassword,
        )
    }

    if (state.passwordChanged) {
        AlertDialog(
            onDismissRequest = { /* The next step is not dismissible: the session is over. */ },
            title = { Text("Senha alterada") },
            text = {
                Text(
                    "Todas as sessões da conta foram encerradas, incluindo a deste aparelho. " +
                        "Entre novamente com a nova senha.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            },
            confirmButton = {
                TextButton(onClick = viewModel::acknowledgePasswordChanged) { Text("Entendido") }
            },
        )
    }
}

@Composable
private fun SessionCard(session: SessionDto, onRevoke: () -> Unit) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = AccountPresentation.sessionTitle(session),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                val subtitle = AccountPresentation.sessionSubtitle(session)
                if (subtitle.isNotBlank()) {
                    Text(
                        text = subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (session.current) {
                    Text(
                        text = "Sessão atual · este aparelho",
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
            TextButton(onClick = onRevoke) { Text("Encerrar") }
        }
    }
}

@Composable
private fun PasswordDialog(
    isSaving: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onConfirm: (current: String, new: String, confirmation: String) -> Unit,
) {
    var current by remember { mutableStateOf("") }
    var new by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Alterar senha") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Ao alterar, todas as sessões da conta são encerradas e você " +
                        "entra novamente com a nova senha.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                PasswordField(label = "Senha atual", value = current, onValueChange = { current = it })
                PasswordField(label = "Nova senha", value = new, onValueChange = { new = it })
                PasswordField(
                    label = "Confirmar nova senha",
                    value = confirmation,
                    onValueChange = { confirmation = it },
                )
                errorMessage?.let { message ->
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(message, title = "Confira a senha"),
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = !isSaving,
                onClick = { onConfirm(current, new, confirmation) },
            ) {
                Text(if (isSaving) "Alterando…" else "Alterar senha")
            }
        },
        dismissButton = {
            TextButton(enabled = !isSaving, onClick = onDismiss) { Text("Cancelar") }
        },
    )
}

/**
 * «0.2.0 (2)» of the package that is really installed, from the package
 * manager (audit H-10). The build-config constants are only a fallback:
 * after an update they can describe the previous build, the package cannot.
 */
@Composable
private fun installedVersionLabel(): String {
    val context = androidx.compose.ui.platform.LocalContext.current
    return remember(context) {
        runCatching {
            val info = context.packageManager.getPackageInfo(context.packageName, 0)
            val code = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                info.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                info.versionCode.toLong()
            }
            "${info.versionName} ($code)"
        }.getOrElse { "${BuildConfig.APP_VERSION_NAME} (${BuildConfig.APP_VERSION_CODE})" }
    }
}

@Composable
private fun PasswordField(label: String, value: String, onValueChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = true,
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        modifier = Modifier.fillMaxWidth(),
    )
}
