/** Guided tutorial infrastructure. The scripts are built from the reviewed control catalogue, so every
 * button, link and option of a module is covered, including the ones the mascot cannot point at:
 * `explainOnly` controls stay in the sequence as spoken explanations. A step never clicks. */
import { controlCatalog, panelLabels } from './support-controls.mjs';

// Shared chrome that belongs to every screen: scope bar, help, notifications and sign-out.
const SHARED = ['scope-client', 'scope-contract', 'scope-month', 'global-help', 'global-notifications', 'global-logout'];

function scriptFor(module) {
  // A control belongs to this screen when the catalogue places it here, directly or through `screens`;
  // taking only `module` dragged controls of another screen (for example the photo retry of Equipment).
  const own = controlCatalog.filter(item => item.module === module || item.screens?.includes(module));
  const nav = controlCatalog.filter(item => item.id === 'nav-' + module);
  const shared = SHARED.map(id => controlCatalog.find(item => item.id === id)).filter(Boolean);
  return [...own, ...nav, ...shared].map(item => ({
    target: item.explainOnly ? null : item.id,
    title: item.label,
    body: item.tip
  }));
}

export const tutorialScripts = Object.fromEntries(Object.keys(panelLabels).map(module => [module, scriptFor(module)]));

// One offer per module and session; the gate lives with the mascot and resets when it unmounts.
export function createTutorialGate() {
  const seen = new Set();
  return { offer(module) { if (!module || seen.has(module) || seen.size >= 256) return false; seen.add(module); return true; } };
}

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
