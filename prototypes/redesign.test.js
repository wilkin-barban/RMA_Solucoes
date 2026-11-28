const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = __dirname;
const html = name => fs.readFileSync(path.join(dir, name), 'utf8');
for (const name of ['index.html', ...['site', 'app'].flatMap(type => [1, 2, 3, 4].map(n => `${type}-${n}.html`))]) {
  assert.match(html(name), /<link rel="icon" href="\.\.\/branding\/logo-concept-icon\.png" type="image\/png">/, `${name}: favicon`);
}
console.log('redesign: nine favicons present');

for (const [n, markers] of Object.entries({
  1: ['scroll-progress', 'tilt-card', 'gallery-tabs', 'bento-grid'],
  2: ['editorial-index', 'image-accordion', 'service-comparison'],
  3: ['spotlight', 'media-stage', 'service-switch'],
  4: ['hero-triage', 'region-strip', 'copy-contact']
})) {
  const page = html(`site-${n}.html`);
  for (const marker of markers) assert.ok(page.includes(marker), `site-${n}: ${marker}`);
  assert.ok(page.includes('site-effects.js'), `site-${n}: effects`);
}
console.log('redesign: four public interaction architectures present');
