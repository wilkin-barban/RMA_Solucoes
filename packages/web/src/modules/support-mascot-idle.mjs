// Idle repertoire for the night-maintenance mascot. Pure logic only: the
// component owns timers and rendering, tests drive randomness directly.
export const IDLE_ACTS = Object.freeze([
  Object.freeze({ id: 'gauge', pose: 'thinking', durationMs: 3400, label: 'conferir o manômetro' }),
  Object.freeze({ id: 'wrench', pose: 'answer', durationMs: 3600, label: 'apertar a porca' }),
  Object.freeze({ id: 'visor', pose: 'listening', durationMs: 3200, label: 'limpar o visor e vigiar' }),
  Object.freeze({ id: 'yawn', pose: 'pleased', durationMs: 3800, label: 'bocejar e se espreguiçar' }),
  Object.freeze({ id: 'checklist', pose: 'answer', durationMs: 3600, label: 'marcar a lista de conferência' }),
  Object.freeze({ id: 'valve', pose: 'success', durationMs: 3400, label: 'girar a válvula' })
]);

const clamp01 = value => {
  const n = typeof value === 'function' ? value() : value;
  return Number.isFinite(n) ? Math.min(0.999999, Math.max(0, n)) : 0;
};

// One act every 20-40 s of real idle time.
export function nextIdleDelayMs(random = Math.random) {
  return 20000 + Math.floor(clamp01(random) * 20001);
}

// Never the same act twice in a row, so the repertoire reads as variety.
export function pickIdleAct(random = Math.random, previousId = null) {
  const pool = IDLE_ACTS.filter(act => act.id !== previousId);
  return pool[Math.floor(clamp01(random) * pool.length)] ?? IDLE_ACTS[0];
}

export function idleActById(id) {
  return IDLE_ACTS.find(act => act.id === id) ?? null;
}

// Idle means truly idle: no drag, chat, tutorial, pointing, radar/popover,
// modal, hidden page/mascot, hover/focus invitation, or reduced motion.
export function canPlayIdle(state = {}) {
  return !state.blocked && !state.open && !state.tutorial && !state.guiding &&
    !state.radar && !state.nudge && !state.dragging && !state.hovered &&
    !state.focused && !state.hidden && state.pageVisible !== false &&
    !state.reducedMotion;
}
