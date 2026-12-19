import test from 'node:test';
import assert from 'node:assert/strict';
import { apkSizeLabel, appReleaseCard, releaseNoteLines } from '../src/modules/support-app-release.mjs';

// Forma vazia documentada de GET /api/app/latest-release (Fase 0.4):
// sem release publicada, todos os campos vêm null.
const emptyRelease = {
  versionName: null,
  versionCode: null,
  downloadUrl: null,
  apkSizeBytes: null,
  sha256: null,
  publishedAt: null,
  notes: null,
  minSupportedVersionCode: null
};

const publishedRelease = {
  versionName: '1.0.0',
  versionCode: 1,
  downloadUrl: '/api/app/download-apk',
  apkSizeBytes: 12_400_000,
  sha256: 'a'.repeat(64),
  publishedAt: '2026-12-19T15:00:00.000Z',
  notes: 'Primeira versão do aplicativo.\n\nInclui início, lançamentos e fechamento.\n',
  minSupportedVersionCode: null
};

test('sem release publicada o cartão fica no estado «em breve», sem download', () => {
  assert.deepEqual(appReleaseCard(emptyRelease), { available: false });
  assert.deepEqual(appReleaseCard(null), { available: false });
  assert.deepEqual(appReleaseCard(undefined), { available: false });
  assert.deepEqual(appReleaseCard({}), { available: false });
});

test('anúncio incompleto não vira download: falta versão ou endereço, não há botão', () => {
  assert.deepEqual(appReleaseCard({ ...publishedRelease, versionName: null }), { available: false });
  assert.deepEqual(appReleaseCard({ ...publishedRelease, versionName: '  ' }), { available: false });
  assert.deepEqual(appReleaseCard({ ...publishedRelease, downloadUrl: null }), { available: false });
});

test('com release publicada o cartão mostra versão, data, tamanho, notas e o download do backend', () => {
  const card = appReleaseCard(publishedRelease);
  assert.equal(card.available, true);
  assert.equal(card.versionName, '1.0.0');
  assert.equal(card.versionLabel, 'Versão 1.0.0');
  assert.equal(card.publishedLabel, '19/12/2026');
  assert.equal(card.sizeLabel, '11,8 MB');
  assert.deepEqual(card.noteLines, ['Primeira versão do aplicativo.', 'Inclui início, lançamentos e fechamento.']);
  assert.equal(card.downloadUrl, '/api/app/download-apk');
});

test('tamanho do APK usa pt-BR e some quando o servidor não informa um tamanho válido', () => {
  assert.equal(apkSizeLabel(850 * 1024), '850 KB');
  assert.equal(apkSizeLabel(1024 * 1024), '1,0 MB');
  assert.equal(apkSizeLabel(25_500_000), '24,3 MB');
  assert.equal(apkSizeLabel(null), '');
  assert.equal(apkSizeLabel(0), '');
  assert.equal(apkSizeLabel('muito'), '');
});

test('notas viram linhas limpas e qualquer outro tipo é ignorado', () => {
  assert.deepEqual(releaseNoteLines(' Um \n\nDois\n  '), ['Um', 'Dois']);
  assert.deepEqual(releaseNoteLines(''), []);
  assert.deepEqual(releaseNoteLines(null), []);
  assert.deepEqual(releaseNoteLines(['não', 'é', 'texto']), []);
});

test('data de publicação inválida não quebra o cartão: só fica sem a data', () => {
  const card = appReleaseCard({ ...publishedRelease, publishedAt: 'não é data' });
  assert.equal(card.available, true);
  assert.equal(card.publishedLabel, '');
});
