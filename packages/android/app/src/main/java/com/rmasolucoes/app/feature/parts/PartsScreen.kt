package com.rmasolucoes.app.feature.parts

import android.Manifest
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
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rmasolucoes.app.core.format.BrFormat
import com.rmasolucoes.app.core.network.AlertPresentation
import com.rmasolucoes.app.core.network.PartErrorMessages
import com.rmasolucoes.app.core.network.PartPhotoDto
import com.rmasolucoes.app.data.entries.EntryFormLogic
import com.rmasolucoes.app.data.parts.PartDraft
import com.rmasolucoes.app.data.parts.PartWithPhotos
import com.rmasolucoes.app.data.parts.QueuedPhoto
import com.rmasolucoes.app.data.parts.QueuedPhotoState
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertKind
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Where a new photo is headed: one part, one side. */
private data class PhotoTarget(val partId: String, val kind: String)

/** One cell of a photo side's grid: already on the server, or still in the upload queue. */
private sealed interface PhotoCell {
    data class Server(val photo: PartPhotoDto) : PhotoCell
    data class Queued(val record: QueuedPhoto) : PhotoCell
}

/** What the full-screen viewer is showing: a server photo or a queued local one. */
private sealed interface ViewerTarget {
    data class Server(val partId: String, val photoId: String) : ViewerTarget
    data class Queued(val id: String) : ViewerTarget
}

/**
 * Peças of one visit (Fase 1, increment 4): the server's parts with their
 * cost, and each part's Antes/Depois photos — native camera with review,
 * the system photo picker for the gallery, and the upload queue with its
 * visible state for the photos the connection could not take yet.
 */
@Composable
fun PartsScreen(
    onBack: () -> Unit,
    viewModel: PartsViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var captureTarget by remember { mutableStateOf<PhotoTarget?>(null) }
    var pendingCameraTarget by remember { mutableStateOf<PhotoTarget?>(null) }
    var galleryTarget by remember { mutableStateOf<PhotoTarget?>(null) }
    var cameraDenied by remember { mutableStateOf(false) }
    var viewer by remember { mutableStateOf<ViewerTarget?>(null) }

    val galleryLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        val target = galleryTarget
        galleryTarget = null
        if (uri != null && target != null) {
            scope.launch {
                val bytes = withContext(Dispatchers.IO) { PhotoImageProcessor.compress(context, uri) }
                if (bytes != null) {
                    viewModel.onPhotoReady(target.partId, target.kind, bytes)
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
            captureTarget = pendingCameraTarget
        } else {
            cameraDenied = true
        }
        pendingCameraTarget = null
    }

    LaunchedEffect(Unit) { viewModel.load() }

    LaunchedEffect(state.notice) {
        if (state.notice != null) {
            delay(5000)
            viewModel.consumeNotice()
        }
    }

    if (captureTarget != null) {
        CameraCapture(
            onAccept = { bytes ->
                val target = captureTarget!!
                captureTarget = null
                viewModel.onPhotoReady(target.partId, target.kind, bytes)
            },
            onCancel = { captureTarget = null },
        )
        return
    }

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
                Text("Peças", style = MaterialTheme.typography.headlineMedium)
                Text(
                    text = "Lançamento de ${EntryFormLogic.formatDateBr(viewModel.entryDate)}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        Spacer(Modifier.height(12.dp))

        val writable = viewModel.writable()

        if (state.cachedAtLabel != null) {
            InfoBanner("Sem conexão — mostrando os dados de ${state.cachedAtLabel}. As alterações ficam disponíveis quando a conexão voltar.")
            Spacer(Modifier.height(10.dp))
        }
        if (viewModel.monthClosed) {
            InfoBanner("Este mês está fechado e não permite alterar peças nem fotos.")
            Spacer(Modifier.height(10.dp))
        }

        state.notice?.let { notice ->
            NoticeCard(notice) { viewModel.consumeNotice() }
            Spacer(Modifier.height(10.dp))
        }

        state.actionError?.let { message ->
            AppAlertCard(
                alert = AlertPresentation.fromMessage(message),
                onDismiss = viewModel::dismissActionError,
            )
            Spacer(Modifier.height(10.dp))
        }

        if (cameraDenied) {
            AppAlertCard(
                alert = com.rmasolucoes.app.core.network.AlertContent(
                    title = "Câmera não permitida",
                    body = "Você pode permitir a câmera nas configurações do aparelho ou adicionar a foto pela galeria.",
                ),
                kind = AppAlertKind.WARNING,
                onDismiss = { cameraDenied = false },
            )
            Spacer(Modifier.height(10.dp))
        }

        when {
            state.form != null -> PartFormContent(
                state = state,
                viewModel = viewModel,
            )

            state.isLoading && state.data == null -> CenteredLoading("Carregando as peças…")

            state.errorMessage != null && state.data == null -> {
                AppAlertCard(
                    alert = AlertPresentation.fromMessage(state.errorMessage!!, title = "Não foi possível carregar"),
                )
                Spacer(Modifier.height(10.dp))
                OutlinedButton(onClick = viewModel::load) { Text("Tentar novamente") }
            }

            else -> {
                val data = state.data
                if (data == null || data.items.isEmpty()) {
                    Card(
                        shape = RoundedCornerShape(20.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            "Nenhuma peça neste lançamento.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(18.dp),
                        )
                    }
                } else {
                    data.items.forEach { item ->
                        PartCard(
                            item = item,
                            equipmentName = state.equipments.firstOrNull { it.id == item.part.equipmentId }?.name,
                            queued = state.queuedPhotos.filter { it.partId == item.part.id },
                            writable = writable,
                            viewModel = viewModel,
                            onAddFromCamera = { kind ->
                                val target = PhotoTarget(item.part.id, kind)
                                val granted = ContextCompat.checkSelfPermission(
                                    context, Manifest.permission.CAMERA,
                                ) == PackageManager.PERMISSION_GRANTED
                                if (granted) {
                                    captureTarget = target
                                } else {
                                    pendingCameraTarget = target
                                    cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                                }
                            },
                            onAddFromGallery = { kind ->
                                galleryTarget = PhotoTarget(item.part.id, kind)
                                galleryLauncher.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                                )
                            },
                            onViewServer = { photoId -> viewer = ViewerTarget.Server(item.part.id, photoId) },
                            onViewQueued = { id -> viewer = ViewerTarget.Queued(id) },
                        )
                        Spacer(Modifier.height(12.dp))
                    }
                }
                if (writable) {
                    Spacer(Modifier.height(4.dp))
                    Button(
                        onClick = viewModel::startNewPart,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null)
                        Text("Nova peça")
                    }
                }
            }
        }
        Spacer(Modifier.height(24.dp))
    }

    state.pendingDeletePart?.let { item ->
        AlertDialog(
            onDismissRequest = viewModel::dismissDeletePart,
            title = { Text("Excluir peça") },
            text = {
                Text(
                    "Excluir a peça «${item.part.name}»?" +
                        if (item.photos.isNotEmpty()) " As ${item.photos.size} fotos dela também serão excluídas." else "",
                )
            },
            confirmButton = {
                TextButton(onClick = viewModel::confirmDeletePart) {
                    Text("Excluir", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissDeletePart) { Text("Cancelar") }
            },
        )
    }

    state.pendingDeletePhoto?.let { (item, photo) ->
        AlertDialog(
            onDismissRequest = viewModel::dismissDeletePhoto,
            title = { Text("Excluir foto") },
            text = {
                Text("Excluir esta foto do ${if (photo.kind == "BEFORE") "Antes" else "Depois"} da peça «${item.part.name}»?")
            },
            confirmButton = {
                TextButton(onClick = viewModel::confirmDeletePhoto) {
                    Text("Excluir", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissDeletePhoto) { Text("Cancelar") }
            },
        )
    }

    viewer?.let { target ->
        PhotoViewer(
            target = target,
            viewModel = viewModel,
            onClose = { viewer = null },
        )
    }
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

// --- Part card and its photos --------------------------------------------------

@Composable
private fun PartCard(
    item: PartWithPhotos,
    equipmentName: String?,
    queued: List<QueuedPhoto>,
    writable: Boolean,
    viewModel: PartsViewModel,
    onAddFromCamera: (String) -> Unit,
    onAddFromGallery: (String) -> Unit,
    onViewServer: (String) -> Unit,
    onViewQueued: (String) -> Unit,
) {
    val part = item.part
    Card(
        shape = RoundedCornerShape(20.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(
                        part.name,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        equipmentName ?: "Máquina não identificada",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (!part.notes.isNullOrBlank()) {
                        Text(
                            part.notes,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Text(
                    BrFormat.brl(part.costCents),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.ExtraBold,
                )
            }

            Spacer(Modifier.height(12.dp))
            PhotoKindSection(
                partId = part.id,
                title = "Antes",
                kind = "BEFORE",
                serverPhotos = item.photosOfKind("BEFORE"),
                queued = queued.filter { it.kind == "BEFORE" },
                writable = writable,
                viewModel = viewModel,
                onAddFromCamera = onAddFromCamera,
                onAddFromGallery = onAddFromGallery,
                onViewServer = onViewServer,
                onViewQueued = onViewQueued,
                onDeleteServer = { photo -> viewModel.requestDeletePhoto(item, photo) },
            )
            Spacer(Modifier.height(12.dp))
            PhotoKindSection(
                partId = part.id,
                title = "Depois",
                kind = "AFTER",
                serverPhotos = item.photosOfKind("AFTER"),
                queued = queued.filter { it.kind == "AFTER" },
                writable = writable,
                viewModel = viewModel,
                onAddFromCamera = onAddFromCamera,
                onAddFromGallery = onAddFromGallery,
                onViewServer = onViewServer,
                onViewQueued = onViewQueued,
                onDeleteServer = { photo -> viewModel.requestDeletePhoto(item, photo) },
            )

            if (writable) {
                Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                    TextButton(onClick = { viewModel.startEditPart(item) }) { Text("Editar") }
                    TextButton(onClick = { viewModel.requestDeletePart(item) }) {
                        Text("Excluir", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}

@Composable
private fun PhotoKindSection(
    partId: String,
    title: String,
    kind: String,
    serverPhotos: List<PartPhotoDto>,
    queued: List<QueuedPhoto>,
    writable: Boolean,
    viewModel: PartsViewModel,
    onAddFromCamera: (String) -> Unit,
    onAddFromGallery: (String) -> Unit,
    onViewServer: (String) -> Unit,
    onViewQueued: (String) -> Unit,
    onDeleteServer: (PartPhotoDto) -> Unit,
) {
    val total = serverPhotos.size + queued.size
    Text(
        "$title · $total de ${PartErrorMessages.MAX_PHOTOS_PER_KIND}",
        style = MaterialTheme.typography.labelLarge,
        fontWeight = FontWeight.Bold,
    )
    Spacer(Modifier.height(6.dp))
    if (total == 0) {
        Text(
            "Nenhuma foto.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    } else {
        // At most 5 server photos per side plus a few queued ones: plain
        // rows of three, no nested lazy grid inside the scrolling column.
        val cells: List<PhotoCell> =
            serverPhotos.map { PhotoCell.Server(it) } + queued.map { PhotoCell.Queued(it) }
        cells.chunked(3).forEach { rowCells ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                rowCells.forEach { cell ->
                    when (cell) {
                        is PhotoCell.Server -> ServerPhotoThumb(
                            partId = partId,
                            photo = cell.photo,
                            viewModel = viewModel,
                            onClick = { onViewServer(cell.photo.id) },
                            onDelete = if (writable) ({ onDeleteServer(cell.photo) }) else null,
                        )
                        is PhotoCell.Queued -> QueuedPhotoThumb(
                            record = cell.record,
                            viewModel = viewModel,
                            onClick = { onViewQueued(cell.record.id) },
                        )
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
        }
    }
    if (writable && total < PartErrorMessages.MAX_PHOTOS_PER_KIND) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { onAddFromCamera(kind) }) { Text("Câmera") }
            OutlinedButton(onClick = { onAddFromGallery(kind) }) { Text("Galeria") }
        }
    }
}

@Composable
private fun ServerPhotoThumb(
    partId: String,
    photo: PartPhotoDto,
    viewModel: PartsViewModel,
    onClick: () -> Unit,
    onDelete: (() -> Unit)?,
) {
    var bytes by remember(photo.id) { mutableStateOf<ByteArray?>(null) }
    var attempted by remember(photo.id) { mutableStateOf(false) }
    LaunchedEffect(photo.id) {
        bytes = viewModel.serverPhotoBytes(partId, photo.id)
        attempted = true
    }
    Box(
        modifier = Modifier
            .size(104.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .clickable(onClick = onClick),
    ) {
        if (attempted && bytes == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(
                    "Foto",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        } else {
            PhotoImage(bytes = bytes, contentDescription = "Foto da peça")
        }
        if (onDelete != null) {
            TextButton(
                onClick = onDelete,
                modifier = Modifier.align(Alignment.BottomEnd),
            ) {
                Text("Excluir", color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

@Composable
private fun QueuedPhotoThumb(
    record: QueuedPhoto,
    viewModel: PartsViewModel,
    onClick: () -> Unit,
) {
    var bytes by remember(record.id) { mutableStateOf<ByteArray?>(null) }
    LaunchedEffect(record.id) {
        bytes = withContext(Dispatchers.IO) {
            runCatching { viewModel.queuedPhotoFile(record.id).readBytes() }.getOrNull()
        }
    }
    Column {
        Box(
            modifier = Modifier
                .size(104.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .clickable(onClick = onClick),
        ) {
            PhotoImage(bytes = bytes, contentDescription = "Foto aguardando envio")
        }
        Spacer(Modifier.height(4.dp))
        when (record.state) {
            QueuedPhotoState.PENDING -> Text(
                "Aguardando envio",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            QueuedPhotoState.UPLOADING -> Text(
                "Enviando…",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            QueuedPhotoState.ERROR -> {
                Text(
                    "Erro no envio",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.error,
                )
                Text(
                    PartErrorMessages.forError(record.lastErrorCode),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row {
                    TextButton(onClick = { viewModel.retryQueued(record.id) }) { Text("Tentar de novo") }
                    TextButton(onClick = { viewModel.discardQueued(record.id) }) {
                        Text("Descartar", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}

@Composable
private fun PhotoImage(bytes: ByteArray?, contentDescription: String) {
    val bitmap = remember(bytes) {
        bytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }
    }
    if (bitmap != null) {
        Image(
            bitmap = bitmap.asImageBitmap(),
            contentDescription = contentDescription,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize(),
        )
    } else {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
        }
    }
}


// --- Part form -------------------------------------------------------------------

@Composable
private fun PartFormContent(
    state: PartsUiState,
    viewModel: PartsViewModel,
) {
    val form = state.form ?: return
    val draft = form.draft

    fun update(transform: (PartDraft) -> PartDraft) = viewModel.updateDraft(transform(draft))

    Column {
        Text(
            if (draft.editingId != null) "Editar peça" else "Nova peça",
            style = MaterialTheme.typography.headlineMedium,
        )
        Spacer(Modifier.height(16.dp))

        OutlinedTextField(
            value = draft.name,
            onValueChange = { value -> if (value.length <= 200) update { it.copy(name = value) } },
            label = { Text("Nome da peça") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(12.dp))

        Text("Máquina", style = MaterialTheme.typography.labelLarge)
        if (state.equipments.isEmpty()) {
            Text(
                "Nenhum equipamento carregado.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            state.equipments.forEach { equipment ->
                FilterChip(
                    selected = draft.equipmentId == equipment.id,
                    onClick = { update { it.copy(equipmentId = equipment.id) } },
                    label = { Text(equipment.name) },
                    modifier = Modifier.padding(end = 8.dp, top = 4.dp),
                )
            }
        }
        Spacer(Modifier.height(12.dp))

        OutlinedTextField(
            value = draft.costText,
            onValueChange = { value ->
                update { it.copy(costText = value.filter { c -> c.isDigit() || c == ',' || c == '.' }.take(14)) }
            },
            label = { Text("Custo (R$)") },
            placeholder = { Text("99,90") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(12.dp))

        OutlinedTextField(
            value = draft.notes,
            onValueChange = { value -> if (value.length <= 2000) update { it.copy(notes = value) } },
            label = { Text("Observação") },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
        )

        form.alert?.let { alert ->
            Spacer(Modifier.height(12.dp))
            AppAlertCard(alert = alert)
        }

        Spacer(Modifier.height(16.dp))
        Button(
            onClick = viewModel::savePart,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (form.isSaving) "Salvando…" else if (draft.editingId != null) "Salvar alterações" else "Adicionar peça")
        }
        OutlinedButton(
            onClick = viewModel::cancelForm,
            enabled = !form.isSaving,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Cancelar")
        }
    }
}

// --- Full-screen viewer ------------------------------------------------------------

@Composable
private fun PhotoViewer(
    target: ViewerTarget,
    viewModel: PartsViewModel,
    onClose: () -> Unit,
) {
    var bytes by remember(target) { mutableStateOf<ByteArray?>(null) }
    LaunchedEffect(target) {
        bytes = when (target) {
            is ViewerTarget.Server -> viewModel.serverPhotoBytes(target.partId, target.photoId)
            is ViewerTarget.Queued -> withContext(Dispatchers.IO) {
                runCatching { viewModel.queuedPhotoFile(target.id).readBytes() }.getOrNull()
            }
        }
    }
    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
        ) {
            PhotoImage(bytes = bytes, contentDescription = "Foto ampliada")
            TextButton(
                onClick = onClose,
                modifier = Modifier.align(Alignment.TopEnd).padding(12.dp),
            ) {
                Text("Fechar")
            }
        }
    }
}
