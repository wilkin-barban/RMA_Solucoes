import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('reminders are deduplicated by scope and state with a quiet period',async()=>{
 const {createReminderGate}=await import('../src/modules/support-reminders.mjs');
 const gate=createReminderGate(45000);
 assert.equal(gate.offer('a','review_draft',1000),true);
 assert.equal(gate.offer('a','review_draft',50000),false);
 assert.equal(gate.offer('b','review_draft',13000),false);
 assert.equal(gate.offer('b','review_draft',47000),true);
 assert.equal(gate.offer('a','verify_credit',93000),true);
 assert.equal(gate.offer('b',null,120000),false);
});
test('proactive reminders pause outside visible work; idle gestures respect reduced motion',async()=>{
 const ui=await readFile(new URL('../src/modules/Support.jsx',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/modules/support.css',import.meta.url),'utf8');
 assert.match(ui,/visibilitychange/);
 assert.match(ui,/Fechar aviso/);
 assert.match(ui,/reminderGate.offer\(dedupScope,code\)/);
 assert.match(ui,/!blocked&&!open&&current.pageVisible/);
 assert.match(css,/support-mascot-breathe[^}]*infinite/);
 assert.match(css,/support-mascot-wave-fade[^}]*infinite/);
 assert.match(css,/prefers-reduced-motion:\s*reduce\)\{\.support-mascot-art \*\{animation:none!important/);
});

test('a month reminder does not repeat just because a different visit is selected',async()=>{
 const {reminderScope}=await import('../src/modules/support-reminders.mjs');
 const common={clientId:'c',contractId:'t',month:'2026-12'};
 const a={...common,entryId:'a'}, b={...common,entryId:'b'};
 assert.equal(reminderScope(a,'review_draft'),reminderScope(b,'review_draft'));
 assert.equal(reminderScope(a,'month_locked'),reminderScope(b,'month_locked'));
 assert.notEqual(reminderScope(a,'link_equipment'),reminderScope(b,'link_equipment'));
});

// R8-D2: the radar codes live in the backend SQL and their labels in this package. Nothing tied them
// together, so a new code could ship without a label (or a label could outlive its code).
test('every radar code the backend can emit has a label, and no label outlives its code', async () => {
  const { readFile } = await import('node:fs/promises');
  const labels = await import('../src/modules/support-assistance.mjs');
  const backend = await readFile(new URL('../../backend/src/services/support-operational.js', import.meta.url), 'utf8');
  // Both sets are derived independently: the codes the backend SQL can produce, and the labels the panel
  // can render. Comparing a hard-coded list with itself proved nothing (advisory R2-001, R3-001).
  const emitted = [...new Set([...backend.matchAll(/'(review_[a-z_]+|rate_expiring|complete_invoice)'/g)].map(match => match[1]))].sort();
  assert.ok(emitted.length >= 5, `the backend codes are readable: ${emitted.join(', ')}`);
  const labelled = emitted.filter(code => labels.radarLabel(code)).sort();
  assert.deepEqual(labelled, emitted, 'every emitted code has a label');
  // An orphan label is one the panel knows and the backend can no longer emit.
  const orphan = ['review_sent', 'rate_expiring', 'review_billed', 'complete_invoice', 'review_draft']
    .filter(code => labels.radarLabel(code) && !emitted.includes(code));
  assert.deepEqual(orphan, [], 'no label survives without a code');
});

