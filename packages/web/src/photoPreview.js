// Decode only a small grid preview; the caller retains the original for the viewer.
export async function buildPhotoPreview(blob, { width = 240, height = 180, timeoutMs = 15000 } = {}) {
  if (typeof document === 'undefined') throw new Error('photo_preview_requires_document');
  const draw = source => {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('photo_preview_canvas_unavailable');
    context.drawImage(source, 0, 0, width, height);
    const preview = canvas.toDataURL('image/jpeg', 0.8);
    if (!preview.startsWith('data:image/jpeg')) throw new Error('photo_preview_encoding_failed');
    return preview;
  };

  if (typeof createImageBitmap === 'function') {
    let timer, expired = false;
    try {
      const bitmap = await Promise.race([
        Promise.resolve().then(() => createImageBitmap(blob, { resizeWidth: width, resizeHeight: height, resizeQuality: 'medium' })).then(result => {
          if (expired) result.close?.();
          return result;
        }),
        new Promise((_, reject) => { timer = setTimeout(() => { expired = true; reject(new Error('photo_preview_timeout')); }, timeoutMs); })
      ]);
      try { return draw(bitmap); } finally { bitmap.close?.(); }
    } catch { /* Try the image decoder if bitmap decoding or drawing fails. */ }
    finally { clearTimeout(timer); }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      const timer = setTimeout(() => finish(new Error('photo_preview_timeout')), timeoutMs);
      function finish(error) {
        clearTimeout(timer);
        image.onload = null; image.onerror = null;
        if (error) reject(error);
        else {
          try { resolve(draw(image)); } catch (drawError) { reject(drawError); }
        }
      }
      image.onload = () => finish();
      image.onerror = () => finish(new Error('photo_preview_decode_failed'));
      image.src = objectUrl;
    });
  } finally { URL.revokeObjectURL(objectUrl); }
}
