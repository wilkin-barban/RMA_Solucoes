const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = __dirname;
const html = name => fs.readFileSync(path.join(dir, name), 'utf8');
for (const name of ['index.html','site-1.html','app-4.html']) assert.match(html(name), /<link rel="icon" href="\.\.\/branding\/logo-concept-icon\.png" type="image\/png">/, name);
for (const name of ['site-2.html','site-3.html','site-4.html','app-1.html','app-2.html','app-3.html','app-filter.js']) assert.equal(fs.existsSync(path.join(dir,name)), false, `${name} should not exist`);
for (const marker of ['scroll-progress','tilt-card','gallery-tabs','bento-grid','site-effects.js']) assert.ok(html('site-1.html').includes(marker), marker);
for (const marker of ['fleet-filter','app-dashboard.js','91,8%','8,2%','Cobrado','Sem Cobrança','Ausência']) assert.ok(html('app-4.html').includes(marker), marker);
const bento = html('site-1.html').match(/<div class="bento-grid">([\s\S]*?)<\/div><\/section>/)[1];
const services = [...bento.matchAll(/<article class="service">([\s\S]*?)<\/article>/g)].map(match => match[1]);
assert.match(services[0], /<circle cx="16" cy="16" r="9"\/>/);
assert.match(services[1], /M16 3v26M5 9l22 14/);
assert.match(services[2], /M18 3L7 18h8l-1 11/);
assert.match(services[3], /M4 9l12-6 12 6/);
const fonts = fs.readdirSync(path.join(dir,'assets/fonts'));
assert.ok(fonts.length > 0 && fonts.every(name => name.startsWith('ibm-plex-sans-')));
console.log('selected prototypes, removed files, fonts and service icons passed');

for (const [file, patterns] of Object.entries({
  'site.css': [/\.s[234]\b/, /photo-grid/],
  'site-variants.css': [/\.s[234]\b/, /image-accordion/, /editorial-band/, /service-switch/, /hero-triage/, /spotlight/, /region-strip/],
  'site-effects.js': [/image-accordion/, /service-switch/, /hero-triage/, /spotlight/, /data-region/, /data-copy/],
  'app.css': [/\.v[123]\b/, /timeline/, /financial-top/, /bottom-dock/, /ledger/],
  'app-dashboards.css': [/\.v[123]\b/, /field-bars/, /finance-donut/, /financial-top/, /timeline/, /bottom-dock/],
  'app-dashboard.js': [/data-dashboard-view/, /data-dashboard-target/]
})) for (const pattern of patterns) assert.doesNotMatch(html(file), pattern, `${file}: ${pattern}`);
const siteEffects = html('site-effects.js');
for (const feature of ['scroll-progress','tilt-card','cloneNode','IntersectionObserver']) assert.ok(siteEffects.includes(feature), feature);
assert.match(html('site-variants.css'), /@starting-style/);
assert.match(html('site-variants.css'), /prefers-reduced-motion/);
assert.match(html('app-4.html'), /class="fields version-row"/);
console.log('retained effects and removed obsolete selectors passed');
