import { test, expect } from '@playwright/test';

// Wilkin's capture: the /livre privacy note sat flush against the flyout's
// bottom edge at 12px, reading clipped. The footer note must be a padded
// panel inside the window, fully visible, without covering the composer.
async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}

function luminance([r, g, b]) {
  const channel = value => {
    const srgb = value / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`nota do modo livre legível no rodapé do chat em ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await login(page);
    await page.locator('.support-launcher').click();
    const composer = page.locator('#support-question-input');
    await expect(composer).toBeVisible();
    await composer.fill('/livre');
    const note = page.locator('.support-privacy-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText('sua pergunta não é enviada');

    const metrics = await page.evaluate(() => {
      const flyout = document.querySelector('.support-flyout');
      const note = document.querySelector('.support-privacy-note');
      const input = document.querySelector('#support-question-input');
      const send = document.querySelector('[data-support-explain="mascot-chat-send"]');
      const style = getComputedStyle(note);
      const flyoutBox = flyout.getBoundingClientRect();
      const noteBox = note.getBoundingClientRect();
      const inputBox = input.getBoundingClientRect();
      const sendBox = send.getBoundingClientRect();
      const rgb = value => value.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      return {
        fontSize: parseFloat(style.fontSize),
        lineHeight: parseFloat(style.lineHeight),
        padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat),
        color: rgb(style.color),
        background: rgb(style.backgroundColor),
        note: { left: noteBox.left, right: noteBox.right, top: noteBox.top, bottom: noteBox.bottom, height: noteBox.height },
        flyout: { left: flyoutBox.left, right: flyoutBox.right, top: flyoutBox.top, bottom: flyoutBox.bottom },
        inputBottom: inputBox.bottom,
        send: { top: sendBox.top, bottom: sendBox.bottom },
        scrollWidth: note.scrollWidth,
        clientWidth: note.clientWidth,
      };
    });

    // R9 type floor and breathing room on every side of the note.
    expect(metrics.fontSize).toBeGreaterThanOrEqual(13);
    expect(metrics.lineHeight).toBeGreaterThanOrEqual(metrics.fontSize * 1.4);
    expect(metrics.padding[0]).toBeGreaterThanOrEqual(8);
    expect(metrics.padding[1]).toBeGreaterThanOrEqual(10);
    expect(metrics.padding[2]).toBeGreaterThanOrEqual(10);
    expect(metrics.padding[3]).toBeGreaterThanOrEqual(10);
    // Fully inside the flyout, below the composer, not covering send.
    expect(metrics.note.left).toBeGreaterThanOrEqual(metrics.flyout.left);
    expect(metrics.note.right).toBeLessThanOrEqual(metrics.flyout.right + 1);
    expect(metrics.note.bottom).toBeLessThanOrEqual(metrics.flyout.bottom + 1);
    expect(metrics.note.top).toBeGreaterThanOrEqual(metrics.inputBottom);
    expect(metrics.note.top).toBeGreaterThanOrEqual(metrics.send.bottom);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
    // WCAG AA for normal text.
    const [lighter, darker] = [luminance(metrics.color), luminance(metrics.background)].sort((a, b) => b - a);
    expect((lighter + 0.05) / (darker + 0.05)).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({ path: `test-results/mascot-chat-footer-${viewport.width}.png` });
  });
}
