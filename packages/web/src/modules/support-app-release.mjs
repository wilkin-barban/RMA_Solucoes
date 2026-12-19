// Estado do cartão «Aplicativo Android» do módulo Suporte.
//
// O cartão lê ao vivo GET /api/app/latest-release (Fase 0.4): o backend só
// anuncia uma release completa (APK presente, SHA-256 registrado e notas
// escritas); fora isso responde a forma vazia, com todos os campos null.
// Este módulo transforma essa resposta na decisão do cartão — com release
// (versão, data, tamanho, notas e endereço de download) ou sem release
// (cartão visível, texto honesto e nenhum botão ativo) — sem inventar
// nenhum dado que o servidor não tenha anunciado.

const DATE_BR = iso => {
  if (typeof iso !== 'string' || !iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = value => String(value).padStart(2, '0');
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;
};

// Tamanho do APK em pt-BR: «850 KB», «12,4 MB». Bytes inválidos somem.
export function apkSizeLabel(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return '';
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  const mb = size / (1024 * 1024);
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}

// Notas da versão como linhas apresentáveis: aceita o texto único que o
// endpoint devolve (linhas separadas por \n) e descarta linhas vazias.
export function releaseNoteLines(notes) {
  if (typeof notes !== 'string') return [];
  return notes.split('\n').map(line => line.trim()).filter(Boolean);
}

// A release só é «disponível» quando o anúncio está completo: versão e
// endereço de download presentes, como o backend garante ao anunciar.
// Qualquer forma incompleta ou malformada cai no estado «sem release».
export function appReleaseCard(release) {
  const versionName = typeof release?.versionName === 'string' ? release.versionName.trim() : '';
  const downloadUrl = typeof release?.downloadUrl === 'string' ? release.downloadUrl.trim() : '';
  if (!versionName || !downloadUrl) return { available: false };
  return {
    available: true,
    versionName,
    versionLabel: `Versão ${versionName}`,
    publishedLabel: DATE_BR(release.publishedAt),
    sizeLabel: apkSizeLabel(release.apkSizeBytes),
    noteLines: releaseNoteLines(release.notes),
    downloadUrl
  };
}
