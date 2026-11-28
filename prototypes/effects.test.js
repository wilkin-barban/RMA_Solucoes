const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const dir = __dirname;
function control(data) { return { dataset: data, attrs: {}, addEventListener(type, fn) { this[type] = fn; }, setAttribute(key, value) { this.attrs[key] = value; } }; }
const img = {}, desc = {};
const first = control({ image: 'a.png', alt: 'Mecânica', description: 'Linha' });
const second = control({ image: 'b.png', alt: 'Frio', description: 'Câmara' });
const gallery = { querySelector(s) { return s === '[data-gallery-image]' ? img : desc; }, querySelectorAll() { return [first, second]; } };
const siteDocument = { querySelector() { return null; }, querySelectorAll(s) { return s === '[data-gallery]' ? [gallery] : []; } };
vm.runInNewContext(fs.readFileSync(path.join(dir, 'site-effects.js'), 'utf8'), { document: siteDocument });
second.click(); assert.equal(img.src, 'b.png'); assert.equal(img.alt, 'Frio'); assert.equal(desc.textContent, 'Câmara'); assert.equal(first.attrs['aria-pressed'], 'false'); assert.equal(second.attrs['aria-pressed'], 'true');
const all = control({ fleetFilter:'all' }), flow = control({ fleetFilter:'flow' });
const controls = { querySelectorAll() { return [all, flow]; } };
all.closest = flow.closest = () => controls;
const cards = [{ dataset:{ machine:'flow' }, hidden:false }, { dataset:{ machine:'fria' }, hidden:false }];
const dashDocument = { querySelectorAll(s) { return s === '[data-fleet-filter]' ? [all, flow] : s === '[data-machine]' ? cards : []; } };
vm.runInNewContext(fs.readFileSync(path.join(dir, 'app-dashboard.js'), 'utf8'), { document:dashDocument });
flow.click(); assert.equal(cards[0].hidden,false); assert.equal(cards[1].hidden,true); all.click(); assert.ok(cards.every(card => !card.hidden));
console.log('effects: gallery selection and fleet filter passed');

// Financial workspace focus must hide only non-selected modules and restore all.
const views = ['all','pdf','calculator'].map(view => control({ dashboardView:view }));
const viewGroup = { querySelectorAll() { return views; } };
views.forEach(button => button.closest = () => viewGroup);
const panels = ['pdf','calculator','summary'].map(view => ({dataset:{focusPanel:view},hidden:false}));
const viewDoc = { querySelectorAll(s) { if(s==='[data-dashboard-view]') return views; if(s==='[data-focus-panel]') return panels; return []; } };
vm.runInNewContext(fs.readFileSync(path.join(dir,'app-dashboard.js'),'utf8'), {document:viewDoc});
views[1].click(); assert.deepEqual(panels.map(panel => panel.hidden),[false,true,true]);
views[2].click(); assert.deepEqual(panels.map(panel => panel.hidden),[true,false,true]);
views[0].click(); assert.ok(panels.every(panel => !panel.hidden));
console.log('effects: financial focus tabs and restore-all passed');
