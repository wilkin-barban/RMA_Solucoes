package com.rmasolucoes.app.feature.attachments

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.PhotoLibrary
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
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.EntryAttachmentDto
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.feature.parts.CameraCapture
import com.rmasolucoes.app.feature.parts.PhotoImageProcessor
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertDialog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Anexos de uma visita (auditoria Android 2026-12, Fase 6): a evidência em
 * imagens do lançamento, que a API já devolvia dentro do lançamento e o app
 * descartava. Ver em tamanho real, abrir em outro app, fotografar com a
 * câmera nativa ou escolher da galeria (o padrão das fotos de peças) e
 * excluir — com o mês fechado valendo a regra do servidor: leitura aberta,
 * escrita recusada com o motivo (`closing_closed`) no catálogo.
 */
/** Resolves [filename] only when it names a direct child of [dir]. */
internal fun attachmentCacheFile(dir: File, filename: String): File? {
    if (filename.isEmpty() || filename == "." || filename == ".." ||
        filename.contains('/') || filename.contains('\\')
    ) return null
    return runCatching {
        val base = dir.canonicalFile
        val candidate = File(dir, filename).canonicalFile
        candidate.takeIf { it.parentFile == base }
    }.getOrNull()
}

@Composable
fun AttachmentsScreen(
    onBack: () -> Unit,
    viewModel: AttachmentsViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var showCamera by remember { mutableStateOf(false) }
    var cameraDenied by remember { mutableStateOf(false) }
    var viewer by remember { mutableStateOf<EntryAttachmentDto?>(null) }

    val galleryLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val bytes = withContext(Dispatchers.IO) { PhotoImageProcessor.compress(context, uri) }
                if (bytes != null) {
                    viewModel.onPhotoReady(bytes)
                } else {
                    viewModel.showPhotoReadFailure()
                }
            }
        }
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            cameraDenied = false
            showCamera = true
        } else {
            cameraDenied = true
        }
    }

    fun startCamera() {
        val granted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.CAMERA,
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            showCamera = true
        } else {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    fun startGallery() {
        galleryLauncher.launch(
            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
        )
    }

    LaunchedEffect(Unit) { viewModel.load() }

    LaunchedEffect(state.notice) {
        if (state.notice != null) {
            delay(5000)
            viewModel.consumeNotice()
        }
    }

    // Opening outside the app (the Fechamento PDF pattern): the server's
    // own bytes land in the app's cache and the system viewer takes them
    // through the FileProvider.
    LaunchedEffect(state.toOpen) {
        val open = state.toOpen ?: return@LaunchedEffect
        val (attachment, bytes) = open
        val dir = File(context.cacheDir, "anexos").apply { mkdirs() }
        val file = attachmentCacheFile(dir, attachment.filename)
        if (file == null) {
            viewModel.consumeOpen()
            return@LaunchedEffect
        }
        withContext(Dispatchers.IO) { file.writeBytes(bytes) }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, attachment.contentType)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        runCatching { context.startActivity(Intent.createChooser(intent, "Abrir anexo")) }
        viewModel.consumeOpen()
    }

    if (showCamera) {
        CameraCapture(
            onAccept = { bytes ->
                showCamera = false
                viewModel.onPhotoReady(bytes)
            },
            onCancel = { showCamera = false },
        )
        return
    }

    val writable = viewModel.writable()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Voltar")
            }
            Column {
                Text("Anexos", style = MaterialTheme.typography.headlineMedium)
                Text(
                    text = "Lançamento de ${EntryFormLogic.formatDateBr(viewModel.entryDate)}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        Spacer(Modifier.height(12.dp))

        if (viewModel.monthClosed) {
            InfoBanner("Este mês está fechado e não permite alterar anexos.")
            Spacer(Modifier.height(10.dp))
        } else if (!writable) {
            InfoBanner("Somente leitura: os anexos podem ser vistos, mas não alterados.")
            Spacer(Modifier.height(10.dp))
        }

        state.notice?.let { notice ->
            NoticeCard(notice) { viewModel.consumeNotice() }
            Spacer(Modifier.height(10.dp))
        }

        when {
            state.isLoading -> CenteredLoading("Carregando os anexos…")

            state.errorMessage != null && state.attachments.isEmpty() -> {
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível carregar"),
                )
                Spacer(Modifier.height(10.dp))
                OutlinedButton(onClick = viewModel::load) { Text("Tentar novamente") }
            }

            else -> {
                if (writable) {
                    Text(
                        "Adicionar anexo",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { startCamera() },
                            enabled = !state.isUploading,
                        ) {
                            Icon(Icons.Filled.PhotoCamera, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Câmera")
                        }
                        OutlinedButton(
                            onClick = { startGallery() },
                            enabled = !state.isUploading,
                        ) {
                            Icon(Icons.Filled.PhotoLibrary, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Galeria")
                        }
                    }
                    if (state.isUploading) {
                        Spacer(Modifier.height(10.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            CircularProgressIndicator(strokeWidth = 2.5.dp)
                            Text("Enviando o anexo…", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    Spacer(Modifier.height(16.dp))
                }

                if (state.attachments.isEmpty()) {
                    Text(
                        "Nenhum anexo ainda",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (writable) {
                        Text(
                            "Fotografe ou escolha da galeria a imagem que é a evidência desta visita.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                } else {
                    state.attachments.forEachIndexed { index, attachment ->
                        AttachmentRow(
                            attachment = attachment,
                            displayName = attachmentDisplayName(attachment, index),
                            viewModel = viewModel,
                            writable = writable,
                            onOpenViewer = { viewer = attachment },
                        )
                        Spacer(Modifier.height(10.dp))
                    }
                }
            }
        }
    }

    AppAlertDialog(
        alert = state.actionError?.let { message -> AlertPresentation.fromMessage(message) },
        onDismiss = viewModel::dismissActionError,
    )

    AppAlertDialog(
        alert = if (cameraDenied) {
            AlertPresentation.fromMessage(
                "O acesso à câmera foi negado. Escolha uma imagem da galeria ou permita a câmera nas configurações do aparelho.",
                title = "Câmera indisponível",
            )
        } else {
            null
        },
        onDismiss = { cameraDenied = false },
    )

    state.pendingDelete?.let { pending ->
        AlertDialog(
            onDismissRequest = viewModel::dismissDelete,
            title = { Text("Excluir anexo") },
            text = {
                Text(
                    "Excluir o anexo " +
                        "${attachmentDisplayName(pending, state.attachments.indexOf(pending).coerceAtLeast(0))}?",
                )
            },
            confirmButton = {
                Button(
                    onClick = viewModel::confirmDelete,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) {
                    Text("Excluir")
                }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissDelete) { Text("Cancelar") }
            },
        )
    }

    viewer?.let { attachment ->
        AttachmentViewer(
            attachment = attachment,
            displayName = attachmentDisplayName(
                attachment, state.attachments.indexOf(attachment).coerceAtLeast(0),
            ),
            viewModel = viewModel,
            writable = writable,
            onDismiss = { viewer = null },
            onOpenExternal = {
                viewer = null
                viewModel.requestOpen(attachment)
            },
            onDelete = {
                viewer = null
                viewModel.requestDelete(attachment)
            },
        )
    }
}

@Composable
private fun AttachmentRow(
    attachment: EntryAttachmentDto,
    displayName: String,
    viewModel: AttachmentsViewModel,
    writable: Boolean,
    onOpenViewer: () -> Unit,
) {
    Card(
        shape = RoundedCornerShape(20.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpenViewer),
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AttachmentThumb(attachment, displayName, viewModel)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    displayName,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Bold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    attachmentTypeLabel(attachment.contentType),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            IconButton(onClick = { viewModel.requestOpen(attachment) }) {
                Icon(Icons.Filled.OpenInNew, contentDescription = "Abrir anexo em outro app")
            }
            if (writable) {
                IconButton(onClick = { viewModel.requestDelete(attachment) }) {
                    Icon(
                        Icons.Filled.Delete,
                        contentDescription = "Excluir anexo",
                        tint = MaterialTheme.colorScheme.error,
                    )
                }
            }
        }
    }
}

@Composable
private fun AttachmentThumb(
    attachment: EntryAttachmentDto,
    displayName: String,
    viewModel: AttachmentsViewModel,
) {
    var bytes by remember(attachment.id) { mutableStateOf<ByteArray?>(null) }
    var attempted by remember(attachment.id) { mutableStateOf(false) }
    LaunchedEffect(attachment.id) {
        bytes = viewModel.attachmentBytes(attachment)
        attempted = true
    }
    Box(
        modifier = Modifier
            .size(64.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant),
        contentAlignment = Alignment.Center,
    ) {
        val bitmap = remember(bytes) {
            bytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }
        }
        if (bitmap != null) {
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = displayName,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else if (attempted) {
            Text(
                "Foto",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AttachmentViewer(
    attachment: EntryAttachmentDto,
    displayName: String,
    viewModel: AttachmentsViewModel,
    writable: Boolean,
    onDismiss: () -> Unit,
    onOpenExternal: () -> Unit,
    onDelete: () -> Unit,
) {
    var bytes by remember(attachment.id) { mutableStateOf<ByteArray?>(null) }
    LaunchedEffect(attachment.id) {
        bytes = viewModel.attachmentBytes(attachment)
    }
    val bitmap = remember(bytes) {
        bytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }
    }
    Dialog(onDismissRequest = onDismiss) {
        Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                if (bitmap != null) {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = displayName,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 420.dp)
                            .clip(RoundedCornerShape(12.dp)),
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(160.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "Não foi possível mostrar a imagem agora.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                Text(
                    displayName,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Bold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    attachmentTypeLabel(attachment.contentType),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                // FlowRow, not Row: the three text buttons overflow the
                // dialog card at phone width, and a plain Row squeezes
                // the last one - «Fechar» wrapped into «Fec»/«har» (the
                // same latent squeeze PR #150 fixed in the entry card
                // actions). Wrapping keeps every button at its natural
                // size, moving to a second line instead of compressing.
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    TextButton(onClick = onOpenExternal) { Text("Abrir em outro app") }
                    if (writable) {
                        TextButton(
                            onClick = onDelete,
                            colors = ButtonDefaults.textButtonColors(
                                contentColor = MaterialTheme.colorScheme.error,
                            ),
                        ) {
                            Text("Excluir")
                        }
                    }
                    TextButton(onClick = onDismiss) { Text("Fechar") }
                }
            }
        }
    }
}

/**
 * The operator-facing name of an attachment (auditoria Android
 * 30/12/2026, H6): the stored filename is the server's UUID
 * («3f2a…c1.jpg»), which means nothing on screen — a photo reads «Foto N»
 * by its place in the visit's list, anything else «Anexo N». The real
 * filename still names the file on disk and in other apps; only the
 * display changes.
 */
internal fun attachmentDisplayName(attachment: EntryAttachmentDto, index: Int): String =
    if (attachment.contentType.startsWith("image", ignoreCase = true)) {
        "Foto ${index + 1}"
    } else {
        "Anexo ${index + 1}"
    }

private fun attachmentTypeLabel(contentType: String): String = when {
    contentType.contains("png", ignoreCase = true) -> "Imagem PNG"
    contentType.contains("jpeg", ignoreCase = true) || contentType.contains("jpg", ignoreCase = true) ->
        "Imagem JPEG"
    else -> contentType
}

@Composable
private fun CenteredLoading(label: String) {
    Box(Modifier.fillMaxWidth().padding(vertical = 40.dp), contentAlignment = Alignment.Center) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            CircularProgressIndicator(strokeWidth = 2.5.dp)
            Text(label, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
private fun InfoBanner(text: String) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
        )
    }
}

@Composable
private fun NoticeCard(text: String, onOk: () -> Unit) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
            TextButton(onClick = onOk) { Text("OK") }
        }
    }
}
