const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
function button(key, value) { return { dataset: { [key]: value }, setAttribute(name, value) { this[name] = value; } }; }
function group(items) { return { items, addEventListener(name, handler) { this.handler = handler; }, querySelectorAll() { return this.items; } }; }
const areas = group([button('surface', 'site'), button('surface', 'app')]);
const concepts = group([1, 2, 3, 4].map(i => button('concept', String(i))));
const sizes = group([button('size', 'desktop'), button('size', 'mobile')]);
const preview = {}, open = {}, selected = {}, viewport = { classList: { toggle(name, value) { this[name] = value; } } };
const document = { querySelector(selector) { return { '#preview': preview, '#open': open, '#selected': selected, '#viewport': viewport }[selector]; }, querySelectorAll() { return [areas, concepts, sizes]; } };
vm.runInNewContext(script, { document, String });
function click(group, item) { group.handler({ target: { closest() { return item; } } }); }
click(areas, areas.items[0]); assert.equal(preview.src, 'site-1.html'); assert.equal(open.href, 'site-1.html');
click(concepts, concepts.items[3]); assert.equal(preview.src, 'site-4.html');
click(sizes, sizes.items[1]); assert.equal(viewport.classList.mobile, true); assert.equal(preview.src, 'site-4.html');
click(areas, areas.items[1]); assert.equal(preview.src, 'app-4.html');
console.log('hub: area, concept and viewport controls passed');
