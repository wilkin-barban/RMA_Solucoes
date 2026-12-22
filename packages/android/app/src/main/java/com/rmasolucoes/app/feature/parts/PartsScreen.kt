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
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddAPhoto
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
import com.rmasolucoes.app.data.parts.GalleryPhoto
import com.rmasolucoes.app.data.parts.GalleryPhotoSource
import com.rmasolucoes.app.data.parts.PartDraft
import com.rmasolucoes.app.data.parts.PhotoGalleryLogic
import com.rmasolucoes.app.data.parts.PartWithPhotos
import com.rmasolucoes.app.data.parts.PartsFabLogic
import com.rmasolucoes.app.data.parts.QueuedPhoto
import com.rmasolucoes.app.data.parts.QueuedPhotoState
import com.rmasolucoes.app.ui.components.AppAlertCard
import com.rmasolucoes.app.ui.components.AppAlertKind
import com.rmasolucoes.app.ui.components.CardActionButton
import com.rmasolucoes.app.ui.components.CardDangerActionButton
import com.rmasolucoes.app.ui.components.CreateAction
import com.rmasolucoes.app.ui.components.CreateFab
import com.rmasolucoes.app.ui.components.ClaraFilterChip
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Where a new photo is headed: one part, one side. */
private data class PhotoTarget(val partId: String, val kind: String)

/** A photo action chosen on the create button, before its part is known. */
private sealed interface FabPhotoRequest {
    /** Open the camera for one side (Antes or Depois). */
    data class Camera(val kind: String) : FabPhotoRequest

    /** Open the system picker; the side is chosen after the part. */
    data object Gallery : FabPhotoRequest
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
    var gallery by remember { mutableStateOf<Pair<String, Int>?>(null) }
    var fabPartChoice by remember { mutableStateOf<FabPhotoRequest?>(null) }
    var fabGallerySideFor by remember { mutableStateOf<String?>(null) }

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

    fun startCamera(target: PhotoTarget) {
        val granted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.CAMERA,
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            captureTarget = target
        } else {
            pendingCameraTarget = target
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    fun startGallery(target: PhotoTarget) {
        galleryTarget = target
        galleryLauncher.launch(
            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
        )
    }

    // The create button's photo actions act on ONE part: the only part on
    // screen, or the one the operator picks when there are several
    // (PartsFabLogic). The camera opens for the chosen side at once; the
    // gallery asks the side after the part, in its own small dialog.
    fun runFabPhoto(partId: String, request: FabPhotoRequest) {
        when (request) {
            is FabPhotoRequest.Camera -> startCamera(PhotoTarget(partId, request.kind))
            FabPhotoRequest.Gallery -> fabGallerySideFor = partId
        }
    }

    fun resolveFabPhoto(request: FabPhotoRequest) {
        when (val resolution = PartsFabLogic.resolvePhotoTarget(state.data?.items.orEmpty())) {
            PartsFabLogic.PhotoTargetResolution.NoParts -> Unit
            is PartsFabLogic.PhotoTargetResolution.Direct -> runFabPhoto(resolution.partId, request)
            is PartsFabLogic.PhotoTargetResolution.ChoosePart -> fabPartChoice = request
        }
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

    val writable = viewModel.writable()

    Box(Modifier.fillMaxSize()) {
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
                            onOpenGallery = { index -> gallery = item.part.id to index },
                        )
                        Spacer(Modifier.height(12.dp))
                    }
                }
            }
        }
        Spacer(Modifier.height(88.dp))
    }

    // The universal create button (see CreateFab), with this screen's own
    // actions: a new part, a camera photo for either side, or a photo from
    // the gallery. It replaces the old full-width «Nova peça» button and
    // the «Adicionar» tiles of the photo grids — same actions, one place.
    val partsItems = state.data?.items.orEmpty()
    val showCreateFab = writable && state.form == null &&
        !(state.isLoading && state.data == null) &&
        !(state.errorMessage != null && state.data == null)
    if (showCreateFab) {
        CreateFab(
            actions = buildList {
                add(CreateAction("Nova peça", Icons.Filled.Add) { viewModel.startNewPart() })
                if (PartsFabLogic.anySideHasRoom(partsItems, state.queuedPhotos, "BEFORE")) {
                    add(CreateAction("Foto de antes", Icons.Filled.PhotoCamera) {
                        resolveFabPhoto(FabPhotoRequest.Camera("BEFORE"))
                    })
                }
                if (PartsFabLogic.anySideHasRoom(partsItems, state.queuedPhotos, "AFTER")) {
                    add(CreateAction("Foto de depois", Icons.Filled.AddAPhoto) {
                        resolveFabPhoto(FabPhotoRequest.Camera("AFTER"))
                    })
                }
                if (PartsFabLogic.anySideHasRoom(partsItems, state.queuedPhotos, "BEFORE") ||
                    PartsFabLogic.anySideHasRoom(partsItems, state.queuedPhotos, "AFTER")
                ) {
                    add(CreateAction("Foto da galeria", Icons.Filled.PhotoLibrary) {
                        resolveFabPhoto(FabPhotoRequest.Gallery)
                    })
                }
            },
        )
    }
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
                Button(
                    onClick = viewModel::confirmDeletePart,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) {
                    Text("Excluir")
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
                Button(
                    onClick = viewModel::confirmDeletePhoto,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) {
                    Text("Excluir")
                }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissDeletePhoto) { Text("Cancelar") }
            },
        )
    }

    // Several parts on screen: the create button's photo action asks
    // which part receives the photo before anything opens.
    fabPartChoice?.let { request ->
        val items = state.data?.items.orEmpty()
        AlertDialog(
            onDismissRequest = { fabPartChoice = null },
            title = { Text("Qual peça?") },
            text = {
                Column {
                    Text("Escolha a peça que recebe a foto.")
                    Spacer(Modifier.height(8.dp))
                    items.forEach { item ->
                        val queuedForPart = state.queuedPhotos.filter { it.partId == item.part.id }
                        val enabled = when (request) {
                            is FabPhotoRequest.Camera ->
                                PartsFabLogic.sideHasRoom(item, queuedForPart, request.kind)
                            FabPhotoRequest.Gallery ->
                                PartsFabLogic.sideHasRoom(item, queuedForPart, "BEFORE") ||
                                    PartsFabLogic.sideHasRoom(item, queuedForPart, "AFTER")
                        }
                        val counts = PhotoGalleryLogic.SIDES.joinToString(" · ") { kind ->
                            "${PhotoGalleryLogic.sideLabel(kind)} " +
                                "${PartsFabLogic.sideCount(item, queuedForPart, kind)} de ${PartErrorMessages.MAX_PHOTOS_PER_KIND}"
                        }
                        CardActionButton(
                            onClick = {
                                fabPartChoice = null
                                runFabPhoto(item.part.id, request)
                            },
                            enabled = enabled,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("${item.part.name} — $counts")
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { fabPartChoice = null }) { Text("Cancelar") }
            },
        )
    }

    // A gallery photo still needs its side: Antes or Depois of the part.
    fabGallerySideFor?.let { partId ->
        val item = state.data?.items?.firstOrNull { it.part.id == partId }
        if (item != null) {
            val queuedForPart = state.queuedPhotos.filter { it.partId == partId }
            AlertDialog(
                onDismissRequest = { fabGallerySideFor = null },
                title = { Text("Foto da galeria") },
                text = {
                    Column {
                        Text("A foto é do Antes ou do Depois da peça «${item.part.name}»?")
                        Spacer(Modifier.height(8.dp))
                        PhotoGalleryLogic.SIDES.forEach { kind ->
                            CardActionButton(
                                onClick = {
                                    fabGallerySideFor = null
                                    startGallery(PhotoTarget(partId, kind))
                                },
                                enabled = PartsFabLogic.sideHasRoom(item, queuedForPart, kind),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    "${PhotoGalleryLogic.sideLabel(kind)} · " +
                                        "${PartsFabLogic.sideCount(item, queuedForPart, kind)} de ${PartErrorMessages.MAX_PHOTOS_PER_KIND}",
                                )
                            }
                        }
                    }
                },
                confirmButton = {
                    TextButton(onClick = { fabGallerySideFor = null }) { Text("Cancelar") }
                },
            )
        }
    }

    gallery?.let { (partId, initialIndex) ->
        val item = state.data?.items?.firstOrNull { it.part.id == partId }
        if (item != null) {
            PhotoGallery(
                item = item,
                queued = state.queuedPhotos.filter { it.partId == partId },
                initialIndex = initialIndex,
                writable = viewModel.writable(),
                viewModel = viewModel,
                onClose = { gallery = null },
                onDeleteServer = { photo ->
                    gallery = null
                    viewModel.requestDeletePhoto(item, photo)
                },
            )
        }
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
    onOpenGallery: (Int) -> Unit,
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

            Spacer(Modifier.height(14.dp))
            // The photos together in ONE column (Wilkin, 19/12/2026):
            // the Antes section first and the Depois section below it,
            // each with its full-width grid. Adding photos lives on the
            // screen's create button now, not in the grids.
            PhotoGalleryLogic.SIDES.forEach { kind ->
                PhotoKindSection(
                    photos = PhotoGalleryLogic.forSide(item, queued, kind),
                    kind = kind,
                    galleryOffset = PhotoGalleryLogic.sideOffset(item, queued, kind),
                    viewModel = viewModel,
                    onOpenGallery = onOpenGallery,
                    writable = writable,
                )
                Spacer(Modifier.height(12.dp))
            }

            if (writable) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    CardActionButton(onClick = { viewModel.startEditPart(item) }) { Text("Editar") }
                    CardDangerActionButton(onClick = { viewModel.requestDeletePart(item) }) {
                        Text("Excluir")
                    }
                }
            }
        }
    }
}

@Composable
private fun PhotoKindSection(
    photos: List<GalleryPhoto>,
    kind: String,
    galleryOffset: Int,
    viewModel: PartsViewModel,
    onOpenGallery: (Int) -> Unit,
    writable: Boolean,
) {
    val total = photos.size
    Column(Modifier.fillMaxWidth()) {
        Text(
            "${PhotoGalleryLogic.sideLabel(kind)} · $total de ${PartErrorMessages.MAX_PHOTOS_PER_KIND}",
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.Bold,
        )
        Spacer(Modifier.height(6.dp))
        if (total == 0) {
            Text(
                "Nenhuma foto ainda",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            // The add action lives in the universal create button (the
            // operator's chosen pattern): an empty section says where it
            // is, so the first photo is never a guessing game (audit H-12).
            // In a closed month there is no button: no hint either.
            if (writable) {
                Text(
                    "Use o botão + desta tela para adicionar a primeira foto.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.height(6.dp))
        }
        // A uniform grid across the whole column: three equal cells per
        // row, server photos and queued ones in the gallery's own order.
        photos.indices.chunked(3).forEach { rowIndices ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                rowIndices.forEach { cellIndex ->
                    PhotoThumb(
                        photo = photos[cellIndex],
                        viewModel = viewModel,
                        onClick = { onOpenGallery(galleryOffset + cellIndex) },
                        modifier = Modifier.weight(1f),
                    )
                }
                repeat(3 - rowIndices.size) {
                    Spacer(Modifier.weight(1f))
                }
            }
            Spacer(Modifier.height(8.dp))
        }
    }
}

@Composable
private fun PhotoThumb(
    photo: GalleryPhoto,
    viewModel: PartsViewModel,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var bytes by remember(photo.key) { mutableStateOf<ByteArray?>(null) }
    var attempted by remember(photo.key) { mutableStateOf(false) }
    LaunchedEffect(photo.key) {
        bytes = when (photo.source) {
            GalleryPhotoSource.SERVER ->
                viewModel.serverPhotoBytes(photo.partId, photo.serverPhoto!!.id)
            GalleryPhotoSource.QUEUED -> withContext(Dispatchers.IO) {
                runCatching { viewModel.queuedPhotoFile(photo.key).readBytes() }.getOrNull()
            }
        }
        attempted = true
    }
    Column(modifier) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f)
                .clip(RoundedCornerShape(12.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .clickable(onClick = onClick),
        ) {
            if (photo.isPending) {
                PhotoImage(bytes = bytes, contentDescription = "Foto aguardando envio")
            } else if (attempted && bytes == null) {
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
            // A queued photo never looks like a saved one: its state rides
            // on the thumbnail itself, in the queue's own words.
            photo.pendingLabel?.let { label ->
                Text(
                    label,
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = if (photo.queued?.state == QueuedPhotoState.ERROR) {
                        MaterialTheme.colorScheme.onError
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .background(
                            if (photo.queued?.state == QueuedPhotoState.ERROR) {
                                MaterialTheme.colorScheme.error
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant
                            },
                        )
                        .padding(horizontal = 6.dp, vertical = 3.dp),
                )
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
                ClaraFilterChip(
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

// --- Full-screen gallery -----------------------------------------------------------

/**
 * The part's gallery: every saved photo and every queued one, Antes before
 * Depois, in the order [PhotoGalleryLogic.gallery] fixes. A queued photo
 * carries its "not sent yet" label here too, and a parked one its retry and
 * discard; deleting a server photo goes through the screen's existing
 * confirmation (the gallery closes first, so the dialog is never stacked
 * behind this one).
 */
@Composable
private fun PhotoGallery(
    item: PartWithPhotos,
    queued: List<QueuedPhoto>,
    initialIndex: Int,
    writable: Boolean,
    viewModel: PartsViewModel,
    onClose: () -> Unit,
    onDeleteServer: (PartPhotoDto) -> Unit,
) {
    val photos = remember(item, queued) { PhotoGalleryLogic.gallery(item, queued) }
    if (photos.isEmpty()) {
        LaunchedEffect(Unit) { onClose() }
        return
    }
    val pagerState = rememberPagerState(
        initialPage = initialIndex.coerceIn(0, photos.lastIndex),
        pageCount = { photos.size },
    )
    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
        ) {
            HorizontalPager(
                state = pagerState,
                modifier = Modifier.fillMaxSize(),
            ) { page ->
                GalleryPage(photo = photos[page], viewModel = viewModel)
            }
            val current = photos[pagerState.currentPage.coerceIn(0, photos.lastIndex)]
            Row(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        PhotoGalleryLogic.sideLabel(current.kind),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        PhotoGalleryLogic.positionLabel(pagerState.currentPage, photos.size),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                CardActionButton(onClick = onClose) { Text("Fechar") }
            }
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                current.pendingLabel?.let { label ->
                    Text(
                        label,
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = if (current.queued?.state == QueuedPhotoState.ERROR) {
                            MaterialTheme.colorScheme.onError
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                if (current.queued?.state == QueuedPhotoState.ERROR) {
                                    MaterialTheme.colorScheme.error
                                } else {
                                    MaterialTheme.colorScheme.surfaceVariant
                                },
                            )
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    )
                    Spacer(Modifier.height(8.dp))
                }
                if (writable) {
                    when {
                        current.serverPhoto != null -> CardDangerActionButton(
                            onClick = { onDeleteServer(current.serverPhoto) },
                        ) {
                            Text("Excluir foto")
                        }
                        current.queued?.state == QueuedPhotoState.ERROR -> Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            CardActionButton(onClick = { viewModel.retryQueued(current.key) }) {
                                Text("Tentar de novo")
                            }
                            CardDangerActionButton(onClick = { viewModel.discardQueued(current.key) }) {
                                Text("Descartar")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GalleryPage(photo: GalleryPhoto, viewModel: PartsViewModel) {
    var bytes by remember(photo.key) { mutableStateOf<ByteArray?>(null) }
    LaunchedEffect(photo.key) {
        bytes = when (photo.source) {
            GalleryPhotoSource.SERVER ->
                viewModel.serverPhotoBytes(photo.partId, photo.serverPhoto!!.id)
            GalleryPhotoSource.QUEUED -> withContext(Dispatchers.IO) {
                runCatching { viewModel.queuedPhotoFile(photo.key).readBytes() }.getOrNull()
            }
        }
    }
    Box(Modifier.fillMaxSize().padding(vertical = 64.dp), contentAlignment = Alignment.Center) {
        PhotoImage(bytes = bytes, contentDescription = "Foto ampliada")
    }
}
