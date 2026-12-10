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
 assert.match(ui,/O que falta neste mês/);
 assert.match(ui,/Por que não consigo editar ou anexar fotos/);
 assert.match(css,/support-breathe[^}]*infinite/);
 assert.match(css,/support-look[^}]*infinite/);
 assert.match(css,/prefers-reduced-motion:\s*reduce/);
});
