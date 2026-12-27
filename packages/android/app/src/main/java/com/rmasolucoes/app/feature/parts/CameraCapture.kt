package com.rmasolucoes.app.feature.parts

import android.content.Context
import android.graphics.BitmapFactory
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.rmasolucoes.app.ui.theme.ClaraCameraBackdrop
import com.rmasolucoes.app.ui.theme.ClaraCameraForeground
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * In-app camera (plan §5): CameraX preview, capture, and the review the
 * operator accepts or retakes BEFORE anything is compressed and queued —
 * a bad photo never leaves the phone. The capture lands in the app's cache
 * directory and is deleted as soon as it has been processed.
 */
@Composable
fun CameraCapture(
    onAccept: (ByteArray) -> Unit,
    onCancel: () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }
    var reviewFile by remember { mutableStateOf<File?>(null) }
    var isCapturing by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }

    if (reviewFile != null) {
        CameraReview(
            file = reviewFile!!,
            onRetake = {
                reviewFile?.delete()
                reviewFile = null
            },
            onUse = {
                val file = reviewFile!!
                scope.launch {
                    val bytes = withContext(Dispatchers.IO) { PhotoImageProcessor.compress(file) }
                    file.delete()
                    if (bytes != null) onAccept(bytes) else onCancel()
                }
            },
            onCancel = {
                reviewFile?.delete()
                reviewFile = null
                onCancel()
            },
        )
        return
    }

    Box(Modifier.fillMaxSize().background(ClaraCameraBackdrop)) {
        AndroidView(
            factory = { ctx ->
                val previewView = PreviewView(ctx)
                val providerFuture = ProcessCameraProvider.getInstance(ctx)
                providerFuture.addListener({
                    val provider = providerFuture.get()
                    val preview = Preview.Builder().build().also {
                        it.setSurfaceProvider(previewView.surfaceProvider)
                    }
                    val capture = ImageCapture.Builder().build()
                    imageCapture = capture
                    runCatching {
                        provider.unbindAll()
                        provider.bindToLifecycle(
                            lifecycleOwner,
                            CameraSelector.DEFAULT_BACK_CAMERA,
                            preview,
                            capture,
                        )
                    }.onFailure { failed = true }
                }, ContextCompat.getMainExecutor(ctx))
                previewView
            },
            modifier = Modifier.fillMaxSize(),
        )

        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (failed) {
                Text(
                    "Não foi possível abrir a câmera. Adicione a foto pela galeria.",
                    color = ClaraCameraForeground,
                    style = MaterialTheme.typography.bodyMedium,
                )
                Spacer(Modifier.height(10.dp))
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedButton(onClick = onCancel) { Text("Cancelar") }
                Button(
                    enabled = imageCapture != null && !isCapturing,
                    onClick = {
                        val capture = imageCapture ?: return@Button
                        isCapturing = true
                        val file = File(context.cacheDir, "captura-${System.currentTimeMillis()}.jpg")
                        val options = ImageCapture.OutputFileOptions.Builder(file).build()
                        capture.takePicture(
                            options,
                            ContextCompat.getMainExecutor(context),
                            object : ImageCapture.OnImageSavedCallback {
                                override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                                    isCapturing = false
                                    reviewFile = file
                                }

                                override fun onError(exception: ImageCaptureException) {
                                    isCapturing = false
                                    failed = true
                                }
                            },
                        )
                    },
                ) {
                    if (isCapturing) {
                        CircularProgressIndicator(
                            color = ClaraCameraForeground,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(18.dp),
                        )
                    } else {
                        Text("Tirar foto")
                    }
                }
            }
        }
    }
}

/** The just-taken photo, big: «Usar foto» accepts it, «Tirar outra» throws it away. */
@Composable
private fun CameraReview(
    file: File,
    onRetake: () -> Unit,
    onUse: () -> Unit,
    onCancel: () -> Unit,
) {
    var bitmap by remember(file) { mutableStateOf<android.graphics.Bitmap?>(null) }
    LaunchedEffect(file) {
        bitmap = withContext(Dispatchers.IO) {
            runCatching { BitmapFactory.decodeFile(file.absolutePath) }.getOrNull()
        }
    }
    Box(Modifier.fillMaxSize().background(ClaraCameraBackdrop)) {
        bitmap?.let {
            Image(
                bitmap = it.asImageBitmap(),
                contentDescription = "Foto tirada",
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize(),
            )
        }
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                OutlinedButton(onClick = onCancel) { Text("Cancelar") }
                OutlinedButton(onClick = onRetake) { Text("Tirar outra") }
                Button(onClick = onUse) { Text("Usar foto") }
            }
        }
    }
}
