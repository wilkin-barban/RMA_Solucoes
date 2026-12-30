import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const supportCss = await readFile(new URL('../src/modules/support.css', import.meta.url), 'utf8');

const tokenBlock = styles.slice(styles.indexOf('@theme'), styles.indexOf(':root'));
const tokens = Object.fromEntries([...tokenBlock.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})/g)].map(([, name, hex]) => [name, hex]));

const luminance = hex => {
  const channels = [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};
const contrast = (foreground, background) => {
  const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
};
const ruleBody = (css, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `${selector} rule exists`);
  return match[1];
};
const colorToken = (css, selector) => {
  const match = ruleBody(css, selector).match(/(?:^|;)\s*color:\s*var\(--color-([a-z0-9-]+)\)/);
  assert.ok(match, `${selector} reads a colour token`);
  assert.ok(tokens[match[1]], `token ${match[1]} is defined`);
  return tokens[match[1]];
};

test('every small-text accent state reaches WCAG AA contrast on cards and hover cards', () => {
  const selectors = [
    '.wizard-step',
    '.status-guide > summary:hover, .status-guide[open] > summary',
    '.action-card .action-card-go'
  ];
  for (const selector of selectors) {
    const foreground = colorToken(styles, selector);
    for (const background of ['card', 'card-hover']) {
      const ratio = contrast(foreground, tokens[background]);
      assert.ok(ratio >= 4.5, `${selector} on ${background} must reach 4.5:1, got ${ratio.toFixed(2)}:1`);
    }
  }
});

test('the support verdict box declares a real base border and a state border colour', () => {
  assert.doesNotMatch(supportCss, /var\(--line\)/, 'support.css never reads the undefined --line variable');
  const base = ruleBody(supportCss, '.support-prompt-trial');
  assert.match(base, /border:\s*1px solid var\(--color-line\)/, 'the verdict box draws its base border from the design token');
  assert.match(ruleBody(supportCss, '.support-prompt-trial.is-approved'), /border-color:\s*var\(--color-success-line\)/);
  assert.match(ruleBody(supportCss, '.support-prompt-trial.is-rejected'), /border-color:\s*var\(--color-danger-line\)/);
});
