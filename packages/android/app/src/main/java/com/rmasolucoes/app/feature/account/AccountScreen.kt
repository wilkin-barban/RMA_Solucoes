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
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.BuildConfig
import com.rmasolucoes.app.data.cache.writePdfCacheFile
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.SessionDto
import com.rmasolucoes.app.core.security.RecoveryCodeClipboard
import com.rmasolucoes.app.core.security.RecoveryCodeClipboardLogic
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertDialog
import com.rmasolucoes.app.ui.components.AppAlertKind
import com.rmasolucoes.app.ui.components.CardDangerActionButton

/**
 * Minha Conta: the operator, their profile (Fase 2, increment 6), their
 * live sessions by application with remote revoke, the password change,
 * the full 2FA management (setup, enable, recovery codes, disable), the
 * biometric gate switch, the installed version and sign-out. There is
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

    // The downloaded guide goes to the app's cache and out through the
    // system share sheet — the same route the Fechamento PDFs take. The
    // card moved here from Parâmetros in the organization remediation
    // (21/12/2026); Minha conta is where «Mais» now announces it.
    val guideContext = androidx.compose.ui.platform.LocalContext.current
    LaunchedEffect(state.guidePdf) {
        val bytes = state.guidePdf ?: return@LaunchedEffect
        val dir = java.io.File(guideContext.cacheDir, "guia")
        val file = writePdfCacheFile(dir, "central-noturna-guia-primeiros-passos.pdf", bytes) {
            viewModel.reportGuideShareFailure()
        }
        if (file != null) {
            val uri = androidx.core.content.FileProvider.getUriForFile(
                guideContext, "${guideContext.packageName}.fileprovider", file,
            )
            val intent = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(android.content.Intent.EXTRA_STREAM, uri)
                putExtra(android.content.Intent.EXTRA_SUBJECT, "Guia de primeiros passos — Central Noturna")
                addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val launched = runCatching {
                guideContext.startActivity(
                    android.content.Intent.createChooser(intent, "Abrir ou compartilhar o guia"),
                )
            }.isSuccess
            if (!launched) viewModel.reportGuideShareFailure()
        }
        viewModel.consumeGuide()
    }

    // The one-time recovery codes take the whole screen, like the web
    // panel: they are never shown again, so nothing competes with them.
    if (state.recoveryCodes != null) {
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
            RecoveryCodesView(
                codes = state.recoveryCodes!!,
                isBusy = state.isMfaBusy,
                confirmError = state.recoveryConfirmError,
                onConfirm = {
                    if (state.recoveryCodes!!.fromEnable) {
                        viewModel.acknowledgeMfaEnabled()
                    } else {
                        viewModel.confirmRecoveryCodes()
                    }
                },
                onDiscard = viewModel::discardRecoveryCodes,
            )
        }
        return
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

                // Dados de acesso (Fase 2, increment 6): the profile save.
                Text(
                    text = "Dados de acesso",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = "O nome aparece no painel; o e-mail é o seu login. " +
                        "Alterar o e-mail pede a senha atual e encerra todas as sessões.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedButton(
                    onClick = viewModel::openProfileForm,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Editar dados")
                }

                // Verificação em duas etapas (Fase 2, increment 6).
                MfaSection(state = state, viewModel = viewModel)

                // The transient notice is a window too, by Wilkin's
                // call (25/12/2026): the same AppAlertDialog and the
                // same once-per-state gate as the rest of this
                // remediation, even though the notice still consumes
                // itself after 5 seconds. The two results below do
                // block and are born of taps far from this point of
                // the long scroll (a session row below, a section
                // save above): windows now, one at a time.
                AppAlertDialog(
                    alert = state.notice?.let { notice ->
                        AlertPresentation.fromMessage(notice, title = "Pronto")
                    },
                    kind = AppAlertKind.SUCCESS,
                )
                AppAlertDialog(
                    alert = state.actionError?.let { message ->
                        AlertPresentation.fromMessage(message, title = "Não foi possível concluir")
                    },
                )
                AppAlertDialog(
                    alert = state.partialRevokeMessage?.takeIf { state.actionError == null }?.let { message ->
                        AlertPresentation.fromMessage(
                            message,
                            title = "Sessão encerrada com um aviso",
                        )
                    },
                    kind = AppAlertKind.WARNING,
                    onDismiss = viewModel::dismissPartialRevokeMessage,
                )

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

                // Recuperación de senha, vía A: autorizar este celular
                // (clave Keystore + biometría) y redefinir con ella.
                DeviceRecoverySection(state = state, viewModel = viewModel)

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

                // The operator guide (remediation 5): the same PDF the
                // web's Suporte downloads, now living in Minha conta.
                com.rmasolucoes.app.ui.components.GuideCard(
                    isDownloading = state.isDownloadingGuide,
                    error = state.guideError,
                    onDownload = viewModel::downloadGuide,
                )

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
                Button(
                    onClick = viewModel::confirmRevoke,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text("Encerrar sessão") }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissRevoke) { Text("Voltar") }
            },
        )
    }

    // La firma de la vía A: cuando el ViewModel deja un desafío listo, el
    // BiometricPrompt envuelve su Signature (CryptoObject) y la firma
    // resultante vuelve al ViewModel, que la manda al confirm.
    DeviceSignaturePromptEffect(state = state, viewModel = viewModel)

    if (state.showDeviceResetForm) {
        DeviceResetDialog(
            isBusy = state.isDeviceResetBusy,
            errorMessage = state.deviceResetError,
            onDismiss = viewModel::closeDeviceResetForm,
            onConfirm = viewModel::prepareDeviceReset,
        )
    }

    if (state.showDeviceRevokeForm) {
        DeviceRevokeDialog(
            isBusy = state.isDeviceKeyBusy,
            errorMessage = state.deviceKeyError,
            onDismiss = viewModel::closeDeviceRevokeForm,
            onConfirm = viewModel::revokeDeviceKey,
        )
    }

    if (state.deviceResetDone) {
        AlertDialog(
            onDismissRequest = viewModel::consumeDeviceResetDone,
            title = { Text("Senha redefinida") },
            text = {
                Text(
                    "Sua senha foi redefinida com a biometria. Você continua " +
                        "conectado neste aparelho com a nova senha; as outras " +
                        "sessões da conta foram encerradas.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            },
            confirmButton = {
                Button(onClick = viewModel::consumeDeviceResetDone) { Text("Entendi") }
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

    if (state.showProfileForm && state.me != null) {
        ProfileDialog(
            me = state.me!!,
            isSaving = state.isSavingProfile,
            errorMessage = state.profileError,
            onDismiss = viewModel::closeProfileForm,
            onConfirm = viewModel::saveProfile,
        )
    }

    if (state.profileRequiresRelogin) {
        AlertDialog(
            onDismissRequest = { /* The next step is not dismissible: the session is over. */ },
            title = { Text("Dados atualizados") },
            text = {
                Text(
                    "O e-mail de acesso mudou e todas as sessões da conta foram " +
                        "encerradas, incluindo a deste aparelho. Entre novamente " +
                        "com o novo e-mail.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            },
            confirmButton = {
                Button(onClick = viewModel::acknowledgeProfileRelogin) { Text("Entendi") }
            },
        )
    }

    if (state.mfaDisabled) {
        AlertDialog(
            onDismissRequest = { /* The next step is not dismissible: the session is over. */ },
            title = { Text("Verificação em duas etapas desativada") },
            text = {
                Text(
                    "Todas as sessões da conta foram encerradas, incluindo a " +
                        "deste aparelho. Entre novamente.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            },
            confirmButton = {
                Button(onClick = viewModel::acknowledgeMfaDisabled) { Text("Entendi") }
            },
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
                Button(onClick = viewModel::acknowledgePasswordChanged) { Text("Entendi") }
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
            CardDangerActionButton(onClick = onRevoke) { Text("Encerrar") }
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
            Button(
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
    var passwordVisible by remember { mutableStateOf(false) }
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = true,
        visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
        trailingIcon = {
            IconButton(onClick = { passwordVisible = !passwordVisible }) {
                Icon(
                    imageVector = if (passwordVisible) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                    contentDescription = if (passwordVisible) "Ocultar senha" else "Mostrar senha",
                )
            }
        },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        modifier = Modifier.fillMaxWidth(),
    )
}

/**
 * Verificação em duas etapas (Fase 2, increment 6): the same management
 * the web panel offers — activate with the authenticator's code, see
 * the one-time recovery codes, regenerate them behind password + code
 * with their confirmation, and deactivate behind the same proof. The
 * server's rules ride along: activating and deactivating revoke every
 * session, and a regenerated batch only takes effect on confirmation.
 */
@Composable
private fun MfaSection(state: AccountUiState, viewModel: AccountViewModel) {
    val enabled = state.me?.mfaEnabled == true
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "Verificação em duas etapas",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = if (enabled) "Ativa" else "Desativada",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            Text(
                text = "Opcional. Adiciona um código de 6 dígitos do aplicativo " +
                    "autenticador ao login. Os códigos de recuperação são exibidos " +
                    "uma única vez, quando você os gera: esta tela nunca mostra " +
                    "códigos antigos — se você perdeu o conjunto atual, gere um novo.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (!enabled && state.mfaSetup == null) {
                Button(
                    onClick = viewModel::startMfaSetup,
                    enabled = !state.isMfaBusy,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (state.isMfaBusy) "Preparando…" else "Ativar verificação em duas etapas")
                }
                state.mfaError?.let { message ->
                    AppAlertCard(alert = AlertPresentation.fromMessage(message, title = "Não foi possível preparar"))
                }
            }
            state.mfaSetup?.let { setup ->
                MfaSetupForm(
                    secret = setup.secret,
                    otpauth = setup.otpauth,
                    isBusy = state.isMfaBusy,
                    errorMessage = state.mfaError,
                    onConfirm = viewModel::confirmMfaEnable,
                    onCancel = viewModel::cancelMfaSetup,
                )
            }
            if (enabled) {
                if (!state.showRegenerateForm && !state.showDisableForm) {
                    OutlinedButton(
                        onClick = viewModel::openRegenerateForm,
                        enabled = !state.isMfaBusy,
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Gerar novos códigos de recuperação") }
                    OutlinedButton(
                        onClick = viewModel::openDisableForm,
                        enabled = !state.isMfaBusy,
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Desativar verificação") }
                }
                if (state.showRegenerateForm) {
                    MfaProofForm(
                        title = "Gerar novos códigos",
                        explanation = "Os códigos novos só passam a valer quando você os " +
                            "confirmar na tela seguinte; até lá, os atuais continuam válidos.",
                        passwordLabel = "Senha atual",
                        codeLabel = "Código atual (autenticador ou recuperação)",
                        confirmLabel = "Gerar códigos",
                        isBusy = state.isMfaBusy,
                        errorMessage = state.mfaError,
                        onConfirm = viewModel::regenerateRecoveryCodes,
                        onCancel = viewModel::closeRegenerateForm,
                    )
                }
                if (state.showDisableForm) {
                    MfaProofForm(
                        title = "Desativar a verificação",
                        explanation = "Ao desativar, todas as sessões da conta são " +
                            "encerradas e você entra novamente, como no painel web.",
                        passwordLabel = "Senha atual",
                        codeLabel = "Código atual (autenticador ou recuperação)",
                        confirmLabel = "Desativar verificação",
                        isBusy = state.isMfaBusy,
                        errorMessage = state.mfaError,
                        danger = true,
                        onConfirm = viewModel::disableMfa,
                        onCancel = viewModel::closeDisableForm,
                    )
                }
            }
        }
    }
}

@Composable
private fun MfaSetupForm(
    secret: String,
    otpauth: String,
    isBusy: Boolean,
    errorMessage: String?,
    onConfirm: (String) -> Unit,
    onCancel: () -> Unit,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var code by remember { mutableStateOf("") }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            text = "Abra seu aplicativo autenticador e cadastre a conta com a chave " +
                "manual abaixo (ou pelo link), depois informe o código de 6 dígitos " +
                "que ele mostrar.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            text = "Chave manual",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            text = secret,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Bold,
        )
        OutlinedButton(
            onClick = {
                runCatching {
                    context.startActivity(
                        android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(otpauth)),
                    )
                }
            },
            modifier = Modifier.fillMaxWidth(),
        ) { Text("Abrir no aplicativo autenticador") }
        OutlinedTextField(
            value = code,
            onValueChange = { incoming -> code = incoming.filter { it.isDigit() }.take(6) },
            label = { Text("Código de 6 dígitos") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            enabled = !isBusy,
            modifier = Modifier.fillMaxWidth(),
        )
        errorMessage?.let { message ->
            AppAlertCard(alert = AlertPresentation.fromMessage(message, title = "Confira o código"))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(onClick = { onConfirm(code) }, enabled = !isBusy) {
                Text(if (isBusy) "Confirmando…" else "Confirmar ativação")
            }
            OutlinedButton(onClick = onCancel, enabled = !isBusy) { Text("Cancelar") }
        }
    }
}

@Composable
private fun MfaProofForm(
    title: String,
    explanation: String,
    passwordLabel: String,
    codeLabel: String,
    confirmLabel: String,
    isBusy: Boolean,
    errorMessage: String?,
    danger: Boolean = false,
    onConfirm: (String, String) -> Unit,
    onCancel: () -> Unit,
) {
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = explanation,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        PasswordField(label = passwordLabel, value = password, onValueChange = { password = it })
        OutlinedTextField(
            value = code,
            onValueChange = { code = it },
            label = { Text(codeLabel) },
            singleLine = true,
            enabled = !isBusy,
            modifier = Modifier.fillMaxWidth(),
        )
        errorMessage?.let { message ->
            AppAlertCard(alert = AlertPresentation.fromMessage(message, title = "Confira os dados"))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(
                onClick = { onConfirm(password, code) },
                enabled = !isBusy,
                colors = if (danger) {
                    ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                } else {
                    ButtonDefaults.buttonColors()
                },
            ) {
                Text(if (isBusy) "Aguarde…" else confirmLabel)
            }
            OutlinedButton(onClick = onCancel, enabled = !isBusy) { Text("Cancelar") }
        }
    }
}

/**
 * The one-time recovery codes, full screen like the web panel: they are
 * never shown again, so nothing else competes with them. A fresh
 * activation ends in the re-login («Já salvei, sair»); a regenerated
 * batch asks for its confirmation first, and discarding keeps the
 * previous codes valid.
 */
@Composable
private fun RecoveryCodesView(
    codes: RecoveryCodesState,
    isBusy: Boolean,
    confirmError: String?,
    onConfirm: () -> Unit,
    onDiscard: () -> Unit,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var copied by remember { mutableStateOf(false) }
    var copyGeneration by remember { mutableStateOf(0) }
    LaunchedEffect(copyGeneration) {
        if (copyGeneration > 0) {
            kotlinx.coroutines.delay(RecoveryCodeClipboardLogic.CLEAR_TIMEOUT_MS)
            RecoveryCodeClipboard.clear(context)
            copied = false
        }
    }
    DisposableEffect(Unit) {
        onDispose { RecoveryCodeClipboard.clear(context) }
    }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = "Códigos de recuperação",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = "Guarde estes códigos em local seguro. Eles não serão mostrados " +
                "novamente. Cada código só pode ser usado uma vez, no lugar do " +
                "código do autenticador.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Card(
            shape = RoundedCornerShape(18.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                codes.codes.forEach { code ->
                    Text(
                        text = code,
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
        confirmError?.let { message ->
            AppAlertCard(alert = AlertPresentation.fromMessage(message, title = "Não foi possível confirmar"))
        }
        if (copied) {
            AppAlertCard(
                alert = AlertPresentation.fromMessage("Códigos copiados.", title = "Pronto"),
                kind = AppAlertKind.SUCCESS,
            )
        }
        OutlinedButton(
            onClick = {
                RecoveryCodeClipboard.copy(context, codes.codes)
                copied = true
                copyGeneration++
            },
            modifier = Modifier.fillMaxWidth(),
        ) { Text("Copiar códigos") }
        Button(
            onClick = onConfirm,
            enabled = !isBusy,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                when {
                    isBusy -> "Aguarde…"
                    codes.fromEnable -> "Já salvei, sair"
                    else -> "Confirmar códigos"
                },
            )
        }
        if (!codes.fromEnable) {
            OutlinedButton(
                onClick = onDiscard,
                enabled = !isBusy,
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Descartar") }
        }
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun ProfileDialog(
    me: com.rmasolucoes.app.core.network.MeDto,
    isSaving: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onConfirm: (name: String, email: String, currentPassword: String) -> Unit,
) {
    var name by remember { mutableStateOf(me.name) }
    var email by remember { mutableStateOf(me.email) }
    var currentPassword by remember { mutableStateOf("") }
    val emailChanged = email.trim().lowercase() != me.email.trim().lowercase()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Editar dados") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Nome") },
                    singleLine = true,
                    enabled = !isSaving,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("E-mail de acesso") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    enabled = !isSaving,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (emailChanged) {
                    Text(
                        text = "O e-mail é o seu login: alterá-lo encerra todas as " +
                            "sessões e pede a senha atual.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    PasswordField(
                        label = "Senha atual",
                        value = currentPassword,
                        onValueChange = { currentPassword = it },
                    )
                }
                errorMessage?.let { message ->
                    AppAlertCard(alert = AlertPresentation.fromMessage(message, title = "Confira os dados"))
                }
            }
        },
        confirmButton = {
            Button(
                enabled = !isSaving,
                onClick = { onConfirm(name, email, currentPassword) },
            ) {
                Text(if (isSaving) "Salvando…" else "Salvar dados")
            }
        },
        dismissButton = {
            TextButton(enabled = !isSaving, onClick = onDismiss) { Text("Cancelar") }
        },
    )
}

/**
 * El prompt biométrico de la vía A: aparece cuando el ViewModel ya pidió
 * el desafío y dejó el [java.security.Signature] del Keystore en el
 * estado. La privada nunca sale del Keystore: el prompt solo la autoriza
 * y la firma (DER) vuelve al ViewModel en base64 estándar.
 */
@Composable
private fun DeviceSignaturePromptEffect(state: AccountUiState, viewModel: AccountViewModel) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val activity = context as? androidx.fragment.app.FragmentActivity
    LaunchedEffect(state.pendingDeviceSignature?.id) {
        val pending = state.pendingDeviceSignature ?: return@LaunchedEffect
        if (activity == null) {
            viewModel.onDeviceSignatureFailed(
                "Não foi possível abrir a biometria neste aparelho.",
            )
            return@LaunchedEffect
        }
        val authenticators = androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
        val canAuthenticate = androidx.biometric.BiometricManager.from(activity)
            .canAuthenticate(authenticators)
        if (canAuthenticate != androidx.biometric.BiometricManager.BIOMETRIC_SUCCESS) {
            viewModel.onDeviceSignatureFailed(
                "A biometria não está disponível neste aparelho. Autorize o celular " +
                    "novamente ou use «Esqueci minha senha» na tela de entrada.",
            )
            return@LaunchedEffect
        }
        val prompt = androidx.biometric.BiometricPrompt(
            activity,
            androidx.core.content.ContextCompat.getMainExecutor(activity),
            object : androidx.biometric.BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(
                    result: androidx.biometric.BiometricPrompt.AuthenticationResult,
                ) {
                    val signature = result.cryptoObject?.signature ?: pending.signature
                    runCatching {
                        signature.update(pending.payload.toByteArray(Charsets.UTF_8))
                        signature.sign()
                    }.onSuccess { derBytes ->
                        viewModel.onDeviceSignatureReady(
                            android.util.Base64.encodeToString(derBytes, android.util.Base64.NO_WRAP),
                        )
                    }.onFailure {
                        viewModel.onDeviceSignatureFailed(
                            "Não foi possível assinar com a biometria. Tente novamente.",
                        )
                    }
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (errorCode == androidx.biometric.BiometricPrompt.ERROR_USER_CANCELED ||
                        errorCode == androidx.biometric.BiometricPrompt.ERROR_NEGATIVE_BUTTON
                    ) {
                        viewModel.onDeviceSignatureFailed(null)
                    } else {
                        viewModel.onDeviceSignatureFailed(
                            "Não foi possível usar a biometria agora. Tente novamente.",
                        )
                    }
                }
            },
        )
        val promptInfo = androidx.biometric.BiometricPrompt.PromptInfo.Builder()
            .setTitle("Redefinir senha")
            .setSubtitle("Confirme sua biometria para assinar a redefinição")
            .setNegativeButtonText("Cancelar")
            .setAllowedAuthenticators(authenticators)
            .build()
        prompt.authenticate(promptInfo, androidx.biometric.BiometricPrompt.CryptoObject(pending.signature))
    }
}

/**
 * Recuperación de senha, vía A (clave de dispositivo): autorizar este
 * celular con la sesión viva, ver el estado de la autorización, redefinir
 * la senha con la biometría y revocar la autorización (con la senha
 * actual, como manda el endpoint). Sin clave registrada no se ofrece el
 * reset por biometría: el texto explica las otras vías.
 */
@Composable
private fun DeviceRecoverySection(state: AccountUiState, viewModel: AccountViewModel) {
    val mine = state.thisDeviceKey
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "Recuperação de senha neste celular",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = if (mine != null) "Autorizado" else "Não autorizado",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            if (mine != null) {
                Text(
                    text = "Este celular está autorizado: se você esquecer a senha, " +
                        "dá para redefinir aqui com a sua biometria, sem código. " +
                        "A chave fica guardada no aparelho e a impressão digital " +
                        "nunca sai dele.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                mine.label?.takeIf { it.isNotBlank() }?.let { label ->
                    Text(
                        text = "Aparelho: $label",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Button(
                    onClick = viewModel::openDeviceResetForm,
                    enabled = !state.isDeviceResetBusy,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Redefinir senha") }
                OutlinedButton(
                    onClick = viewModel::openDeviceRevokeForm,
                    enabled = !state.isDeviceKeyBusy,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Revogar autorização deste celular") }
            } else {
                Text(
                    text = "Autorize este celular para poder redefinir a senha com a " +
                        "biometria, sem depender de código. Sem um celular autorizado, " +
                        "a redefinição por biometria não fica disponível: nesse caso, " +
                        "use «Esqueci minha senha» na tela de entrada com o código da " +
                        "verificação em duas etapas ou fale com o suporte.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Button(
                    onClick = viewModel::enrollDeviceKey,
                    enabled = !state.isDeviceKeyBusy,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        if (state.isDeviceKeyBusy) {
                            "Autorizando…"
                        } else {
                            "Autorizar este celular para recuperar a senha"
                        },
                    )
                }
            }
            if (!state.showDeviceRevokeForm) {
                state.deviceKeyError?.let { message ->
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(message, title = "Não foi possível concluir"),
                    )
                }
            }
        }
    }
}

@Composable
private fun DeviceResetDialog(
    isBusy: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onConfirm: (new: String, confirmation: String) -> Unit,
) {
    var new by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Redefinir senha") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Escolha a nova senha e confirme com a biometria deste " +
                        "celular. Ao redefinir, todas as outras sessões da conta são " +
                        "encerradas e você continua aqui com a senha nova.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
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
            Button(
                enabled = !isBusy,
                onClick = { onConfirm(new, confirmation) },
            ) {
                Text(if (isBusy) "Aguardando biometria…" else "Continuar com a biometria")
            }
        },
        dismissButton = {
            TextButton(enabled = !isBusy, onClick = onDismiss) { Text("Cancelar") }
        },
    )
}

@Composable
private fun DeviceRevokeDialog(
    isBusy: Boolean,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onConfirm: (currentPassword: String) -> Unit,
) {
    var current by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Revogar autorização?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Este celular deixa de poder redefinir a senha com a " +
                        "biometria. Para confirmar, informe a senha atual da conta.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                PasswordField(label = "Senha atual", value = current, onValueChange = { current = it })
                errorMessage?.let { message ->
                    AppAlertCard(
                        alert = AlertPresentation.fromMessage(message, title = "Confira a senha"),
                    )
                }
            }
        },
        confirmButton = {
            Button(
                enabled = !isBusy,
                onClick = { onConfirm(current) },
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.error,
                    contentColor = MaterialTheme.colorScheme.onError,
                ),
            ) {
                Text(if (isBusy) "Revogando…" else "Revogar autorização")
            }
        },
        dismissButton = {
            TextButton(enabled = !isBusy, onClick = onDismiss) { Text("Voltar") }
        },
    )
}
