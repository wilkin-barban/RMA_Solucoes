import { test, expect } from '@playwright/test';

// Wilkin reported no visible scrollbar in any /app module: the module area
// itself must be the scroll container, with a permanent contrasting bar.
// Headless Chromium defaults to overlay bars that screenshots never paint;
// force classic bars so the probe measures the bar Wilkin sees on desktop.
test.use({ launchOptions: { args: ['--disable-features=OverlayScrollbar'] } });

async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main.app-main[data-support-screen]')).toBeVisible();
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }, { width: 1920, height: 959 }]) {
  test(`barra de deslocamento visível no módulo em ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await login(page);
    const metrics = await page.evaluate(() => {
      const main = document.querySelector('main.app-main');
      const filler = document.createElement('div');
      filler.style.height = '2400px';
      filler.dataset.scrollbarProbe = 'true';
      main.append(filler);
      const style = getComputedStyle(main);
      const before = main.scrollTop;
      main.scrollTop = 600;
      return {
        overflowY: style.overflowY,
        scrollbarWidth: style.scrollbarWidth,
        scrollbarColor: style.scrollbarColor,
        gutter: style.scrollbarGutter,
        clientHeight: main.clientHeight,
        barWidth: main.offsetWidth - main.clientWidth,
        scrollHeight: main.scrollHeight,
        before,
        after: main.scrollTop,
        bodyScrollHeight: document.body.scrollHeight,
        innerHeight: window.innerHeight,
      };
    });
    expect(metrics.overflowY).toBe('scroll');
    // Chromium takes the WebKit pseudo-element bar; Firefox the standard
    // properties. Either way the computed width must not hide it.
    expect(metrics.scrollbarWidth).not.toBe('none');
    expect(metrics.gutter).toContain('stable');
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    expect(metrics.barWidth).toBeGreaterThanOrEqual(10);
    expect(metrics.after).toBeGreaterThan(metrics.before);
    // The shell owns the viewport: the document itself does not grow.
    expect(metrics.bodyScrollHeight).toBeLessThanOrEqual(metrics.innerHeight + 1);
    await page.screenshot({ path: `test-results/app-scrollbar-${viewport.width}.png` });
  });
}
