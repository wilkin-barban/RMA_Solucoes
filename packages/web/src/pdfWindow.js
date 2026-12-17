/** One way to hand a closing PDF to the browser (auditoria 17/12, H2).
 *
 * "Abrir PDF" used to await the fetch and the blob and only then call window.open, outside the
 * click that asked for it, ignoring the result: a popup blocker could swallow the document and
 * the panel said nothing. The tab is now reserved synchronously inside the click, its opener is
 * nulled, it reads "Gerando PDF…" while the server works, and only a validated PDF is navigated
 * into it. A blocked tab is reported back with the object URL so the caller can offer the download
 * and a retry in one message; a failure closes the reserved tab instead of leaving it blank.
 * Object URLs are revoked late, never immediately: a viewer or a download may still be reading.
 */

export const PDF_URL_TTL_MS = 10 * 60_000;

const defaults = () => ({
  openWindow: (...args) => globalThis.window.open(...args),
  createObjectURL: blob => URL.createObjectURL(blob),
  revokeObjectURL: url => URL.revokeObjectURL(url),
  // Deferred, but never a reason to keep a test process (or a page) alive on its own.
  schedule: (callback, delay) => { const timer = setTimeout(callback, delay); timer.unref?.(); return timer; },
  document: globalThis.document
});

/** The PDF a response actually carries, or a thrown problem the caller already knows how to show.
 * A non-OK answer keeps its status and payload; an OK answer that is not a PDF (an error page, a
 * truncated body) is refused instead of being opened as a broken document. */
export async function readPdfBlob(response) {
  if (!response?.ok) {
    const payload = await response?.json?.().catch(() => null);
    throw { status: response?.status, payload, message: payload?.detail ?? payload?.message ?? 'Falha ao gerar PDF' };
  }
  const blob = await response.blob();
  const declared = String(blob?.type || '');
  const signature = blob ? await blob.slice(0, 5).text().catch(() => '') : '';
  if ((declared && !declared.includes('pdf')) || !signature.startsWith('%PDF-')) {
    throw Object.assign(new Error('O servidor não devolveu um PDF válido. Tente gerar o PDF novamente; se persistir, informe o fechamento ao suporte.'), { code: 'invalid_pdf' });
  }
  return blob;
}

const reserveTab = env => {
  const tab = env.openWindow('', '_blank');
  if (!tab) return null;
  try { tab.opener = null; } catch { /* a tab we cannot detach is still the operator's tab */ }
  try {
    tab.document.title = 'Gerando PDF…';
    tab.document.body.textContent = 'Gerando PDF…';
  } catch { /* the placeholder is feedback, never a reason to lose the document */ }
  return tab;
};

/** Open the PDF `request` fetches in a new tab. Call it directly from the click handler: the tab
 * is reserved before the first await, while the browser still trusts the gesture. Returns
 * `{ status: 'opened' }`, or `{ status: 'blocked', url, filename }` when no tab was allowed. */
export async function openPdfInNewTab({ request, filename, env: overrides } = {}) {
  const env = { ...defaults(), ...overrides };
  const tab = reserveTab(env);
  let blob;
  try {
    blob = await readPdfBlob(await request());
  } catch (problem) {
    try { tab?.close(); } catch { /* closing a tab the operator already closed is not a failure */ }
    throw problem;
  }
  const url = env.createObjectURL(blob);
  env.schedule(() => env.revokeObjectURL(url), PDF_URL_TTL_MS);
  if (!tab) return { status: 'blocked', url, filename };
  if (typeof tab.location?.replace === 'function') tab.location.replace(url);
  else tab.location.href = url;
  return { status: 'opened' };
}

/** Download the PDF `request` fetches under `filename`, with the same validation and the same late
 * revocation: the Histórico download used to revoke its URL in the same turn as the click. */
export async function downloadPdf({ request, filename, env: overrides } = {}) {
  const env = { ...defaults(), ...overrides };
  const blob = await readPdfBlob(await request());
  const url = env.createObjectURL(blob);
  const link = env.document.createElement('a');
  link.href = url;
  link.download = filename;
  env.document.body?.append(link);
  link.click();
  link.remove?.();
  env.schedule(() => env.revokeObjectURL(url), PDF_URL_TTL_MS);
  return { status: 'downloaded' };
}
