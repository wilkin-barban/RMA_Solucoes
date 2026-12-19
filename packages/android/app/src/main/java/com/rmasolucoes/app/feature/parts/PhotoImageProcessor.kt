package com.rmasolucoes.app.feature.parts

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import java.io.ByteArrayOutputStream
import java.io.File

/**
 * Device-side photo preparation (plan §5): whatever the camera or the
 * gallery hands over becomes one JPEG with its longest side at most
 * [MAX_SIDE_PX] at quality [JPEG_QUALITY], EXIF rotation applied — phone
 * photos are 4–8 MB and the customer's connection may be tight, while the
 * server accepts at most 10 MB and only JPEG/PNG. The original stays in
 * the phone's gallery when it came from there; the app uploads this copy.
 */
object PhotoImageProcessor {

    const val MAX_SIDE_PX: Int = 2048
    const val JPEG_QUALITY: Int = 85

    /** Compresses the image at [uri] (gallery pick or camera output) into JPEG bytes. */
    fun compress(context: Context, uri: Uri): ByteArray? {
        val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: return null
        return compressBytes(bytes)
    }

    /** Compresses the image stored at [file] (CameraX writes there) into JPEG bytes. */
    fun compress(file: File): ByteArray? {
        if (!file.exists()) return null
        return compressBytes(file.readBytes())
    }

    private fun compressBytes(source: ByteArray): ByteArray? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(source, 0, source.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= MAX_SIDE_PX && bounds.outHeight / (sample * 2) >= MAX_SIDE_PX) {
            sample *= 2
        }
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        var bitmap = BitmapFactory.decodeByteArray(source, 0, source.size, options) ?: return null
        val longest = maxOf(bitmap.width, bitmap.height)
        if (longest > MAX_SIDE_PX) {
            val scale = MAX_SIDE_PX.toFloat() / longest
            bitmap = Bitmap.createScaledBitmap(
                bitmap,
                (bitmap.width * scale).toInt().coerceAtLeast(1),
                (bitmap.height * scale).toInt().coerceAtLeast(1),
                true,
            )
        }
        bitmap = rotatePerExif(bitmap, source)
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)
        return out.toByteArray()
    }

    private fun rotatePerExif(bitmap: Bitmap, source: ByteArray): Bitmap {
        val orientation = runCatching {
            ExifInterface(source.inputStream()).getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL,
            )
        }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
        val degrees = when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> return bitmap
        }
        val matrix = Matrix().apply { postRotate(degrees) }
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    }
}
