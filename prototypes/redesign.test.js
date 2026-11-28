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

for (const [n, marker] of Object.entries({1:'cockpit-kpis',2:'field-bars',3:'finance-donut',4:'fleet-filter'})) {
  const page = html(`app-${n}.html`);
  for (const text of [marker, 'app-dashboard.js', '91,8%', '8,2%', 'Cobrado', 'Sem Cobrança', 'Ausência']) assert.ok(page.includes(text), `app-${n}: ${text}`);
}
console.log('redesign: four dashboard architectures and value shares present');

assert.match(html('site-3.html'), /data-service-panel="parts" hidden/);
for (const n of [3, 4]) assert.match(html(`site-${n}.html`), /class="integrated-brand"/);
assert.match(html('site-2.html'), /class="editorial-headline"/);
assert.match(html('site-4.html'), /class="hero-industrial-photo"/);
const siteCss = fs.readFileSync(path.join(dir,'site-variants.css'),'utf8');
assert.match(siteCss, /grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
console.log('redesign: corrected initial site states and hero structures passed');

// The documented Bento icon belongs to its corresponding service.
const bento = html('site-1.html').match(/<div class="bento-grid">([\s\S]*?)<\/div><\/section>/)[1];
const services = [...bento.matchAll(/<article class="service">([\s\S]*?)<\/article>/g)].map(match => match[1]);
assert.match(services[0], /<circle cx="16" cy="16" r="9"\/>/);
assert.match(services[1], /M16 3v26M5 9l22 14/);
assert.match(services[2], /M18 3L7 18h8l-1 11/);
assert.match(services[3], /M4 9l12-6 12 6/);
const dashboardCss = fs.readFileSync(path.join(dir, 'app-dashboards.css'), 'utf8');
assert.match(dashboardCss, /#visit-table td:nth-child\(-n\+5\)/);
assert.match(dashboardCss, /\.v2 \.dashboard-kpis strong[^}]*white-space:\s*nowrap/);
assert.match(dashboardCss, /\.version-row[^}]*display:\s*flex/);
console.log('redesign: visit-table wrapping, version row and semantic service icons passed');
