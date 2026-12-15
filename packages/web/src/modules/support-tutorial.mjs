/** Guided tutorial infrastructure (R8-H04).
 * Scripts are CURATED per module, in a logical order, instead of dumping the whole
 * control catalogue: a step only exists when the screen really renders that control.
 * - The client/contract/month scope bar is only rendered by overview, entries,
 *   equipment and closing, so only those scripts mention it.
 * - The module "Ajuda" button does not exist in trash, so trash has no help step.
 *   Support renders its own Ajuda button, so its step is reachable.
 * - Command-menu anchors (support-command-*) live in the chat, not on the screen,
 *   so they are not tutorial steps.
 * - Support is summarised (guide, contact, mascot, DeepSeek, prompt) instead of
 *   walking every conditional configuration control.
 * A step never clicks. The last step of every script is the conclusion. */
import { controlCatalog, panelLabels } from './support-controls.mjs';

const SCOPE_MODULES = new Set(['overview', 'entries', 'equipment', 'closing']);
const NO_HELP_MODULES = new Set(['trash']);

// Curated, ordered control ids per module. `explain:` entries are conditional
// areas (configuration wizard, prompt editor, billing state): the mascot points
// at the control when it is actually on screen and degrades to a spoken summary
// when it is not, instead of standing still on every such step. Sensitive or
// destructive explain-only controls (purge, end session) never get a target.
const CURATED = {
  overview: ['overview-client-wizard', 'overview-entry-wizard', 'overview-closing-wizard',
    'overview-status', 'overview-calculation', 'overview-history'],
  entries: ['entries-new', 'entries-save', 'entries-parts', 'entries-edit',
    'entries-add-part', 'entries-photo'],
  equipment: ['equipment-search', 'equipment-add', 'equipment-history', 'equipment-edit',
    'equipment-entries'],
  parameters: ['parameters-add-client', 'parameters-edit-client', 'parameters-contract',
    'parameters-rates', 'parameters-new-rate', 'parameters-holidays'],
  closing: ['closing-create', 'closing-review', 'closing-pdf', 'closing-whatsapp',
    'explain:closing-bill', 'explain:closing-register-payment'],
  history: ['history-filters', 'history-clear', 'history-open-month', 'history-pdf'],
  trash: ['trash-restore-client', 'trash-restore-contract', 'trash-audit',
    'explain:trash-purge-all'],
  account: ['account-profile', 'account-password', 'account-mfa', 'explain:account-session'],
  support: ['support-guide-pdf', 'support-email', 'support-portfolio',
    'support-mascot-toggle', 'support-name',
    'explain:support-config', 'explain:support-prompt-save']
};

const byId = id => controlCatalog.find(item => item.id === id);

function stepFor(spec) {
  const explain = spec.startsWith('explain:');
  const item = byId(explain ? spec.slice('explain:'.length) : spec);
  if (!item) return null;
  return { target: item.explainOnly || item.sensitive ? null : item.id, explain, title: item.label, body: item.tip };
}

function scriptFor(module) {
  const steps = [];
  if (SCOPE_MODULES.has(module)) {
    for (const id of ['scope-client', 'scope-contract', 'scope-month']) steps.push(stepFor(id));
  }
  for (const spec of CURATED[module] ?? []) steps.push(stepFor(spec));
  if (!NO_HELP_MODULES.has(module)) steps.push(stepFor('global-help'));
  steps.push(stepFor('nav-' + module));
  steps.push(stepFor('global-notifications'));
  steps.push(stepFor('global-logout'));
  const label = panelLabels[module] ?? module;
  steps.push({
    target: null,
    title: 'Tutorial concluído',
    body: 'Você viu o essencial de ' + label + '. Para rever um controle, pergunte à mascote onde ele fica ou escreva /tuto para repetir o tutorial. Nada foi alterado no painel.'
  });
  return steps.filter(Boolean);
}

export const tutorialScripts = Object.fromEntries(Object.keys(panelLabels).map(module => [module, scriptFor(module)]));

/** Invitation gate (R8-H05, R9-H05): one offer per session in total — the popover must not
 * reappear module after module over the work area — and an explicit
 * "Agora não" is remembered for every module, persisted per operator in
 * session storage so it survives module changes and mascot remounts. */
export function createTutorialGate(options = {}) {
  const seen = new Set();
  const storage = options.storage ?? null;
  const key = options.key ?? null;
  let dismissed = false;
  try { dismissed = Boolean(key && storage?.getItem(key) === '1'); } catch { dismissed = false; }
  return {
    offer(module) {
      if (!module || dismissed || seen.size >= 1) return false;
      seen.add(module);
      return true;
    },
    dismiss() {
      dismissed = true;
      try { if (key) storage?.setItem(key, '1'); } catch {}
    },
    dismissed: () => dismissed
  };
}

export const tutorialDismissKey = userId => 'rma.support.tutorial-dismissed.' + userId;

export const parseTutorialCommand = text => /^\/(?:tuto|ayuda|ajuda)$/i.test(String(text ?? '').trim());

export function stepAfter(index, direction, total) {
  const next = index + direction;
  return next >= 0 && next < total ? next : null;
}

export function tutorialDrift(scripts, module, inspect) {
  return (scripts[module] ?? []).flatMap((step, index) => {
    if (!step.target) return [];
    const status = inspect(step.target);
    return status === 'ready' ? [] : [{ module, index, target: step.target, status }];
  });
}
