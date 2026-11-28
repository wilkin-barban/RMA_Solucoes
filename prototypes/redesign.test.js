const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = __dirname;
const html = name => fs.readFileSync(path.join(dir, name), 'utf8');
for (const name of ['index.html', ...['site', 'app'].flatMap(type => [1, 2, 3, 4].map(n => `${type}-${n}.html`))]) {
  assert.match(html(name), /<link rel="icon" href="\.\.\/branding\/logo-concept-icon\.png" type="image\/png">/, `${name}: favicon`);
}
console.log('redesign: nine favicons present');
