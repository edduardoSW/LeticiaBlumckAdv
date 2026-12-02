const { test, expect } = require('@playwright/test');

const widths = [320, 360, 375, 390, 414, 768, 1024, 1280, 1440, 1920];

async function noPageOverflow(page) {
  const size = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth
  }));
  expect(size.document, JSON.stringify(size)).toBeLessThanOrEqual(size.viewport + 1);
  expect(size.body, JSON.stringify(size)).toBeLessThanOrEqual(size.viewport + 1);
}

async function insideViewport(locator, page) {
  const rect = await locator.boundingBox();
  expect(rect).toBeTruthy();
  expect(rect.x).toBeGreaterThanOrEqual(-1);
  expect(rect.x + rect.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
}

for (const width of widths) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: width < 768 ? 844 : 1000 }, isMobile: width < 768, hasTouch: width < 1024, deviceScaleFactor: width < 768 ? 2 : 1 });

    test('layout, navigation, carousel, appointment and footer', async ({ page, context }, testInfo) => {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
      await page.goto('/');
      await page.locator('body.site-loaded').waitFor();
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('#siteLoader')).toHaveCount(0);
      expect(await page.evaluate(() => document.fonts.check('600 20px Lora') && document.fonts.check('400 16px Inter'))).toBe(true);
      await noPageOverflow(page);
      expect(await page.evaluate(() => getComputedStyle(document.body).overflowX)).toBe('visible');

      // Sample overflow throughout scroll-triggered animations, not just their end state.
      await page.evaluate(() => {
        window.__overflowSamples = [];
        window.__overflowTimer = setInterval(() => {
          const extra = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          if (extra > 1) window.__overflowSamples.push(extra);
        }, 30);
      });
      for (const selector of ['#inicio', '#servicos', '#agendamento', 'section:has(.faq-wrap)', 'footer']) {
        await page.locator(selector).scrollIntoViewIfNeeded();
        await page.waitForTimeout(1100);
        await noPageOverflow(page);
      }
      await page.locator('section:has(img[alt="Nosso Escritório"])').scrollIntoViewIfNeeded();
      await page.waitForTimeout(1100);
      await noPageOverflow(page);

      // Inspect all card copy, including horizontally offscreen carousel items.
      const clippedText = await page.evaluate(() => {
        const issues = [];
        for (const el of document.querySelectorAll('.service-card h3, .service-card p, .service-list li, .appointment-card h2, .appointment-card h4, .appointment-card p, .hero-service-card h3, .hero-service-card p')) {
          if (!el.getClientRects().length) continue;
          const range = document.createRange();
          range.selectNodeContents(el);
          const bounds = el.getBoundingClientRect();
          for (const r of range.getClientRects()) {
            if (r.right > bounds.right + 2 || r.left < bounds.left - 2) issues.push(el.textContent.trim());
          }
        }
        return [...new Set(issues)];
      });
      expect(clippedText).toEqual([]);

      for (const image of await page.locator('img').all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate(el => el.complete && el.naturalWidth > 0)).toBe(true);
      }
      const portrait = await page.locator('.attorney-portrait').boundingBox();
      expect(portrait.width).toBe(80); expect(portrait.height).toBe(80);

      if (width < 1024) {
        // Open after scrolling: header shrinking must not collapse the menu.
        await page.locator('#mobileMenuToggle').click();
        await expect(page.locator('#mobileMenuToggle')).toHaveAttribute('aria-expanded', 'true');
        const menu = page.locator('#mobileMenu');
        await expect(menu).toBeVisible();
        await insideViewport(menu, page);
        const menuBounds = await menu.boundingBox();
        for (const link of await menu.locator('a').all()) {
          const r = await link.boundingBox();
          expect(r.y + r.height).toBeLessThanOrEqual(menuBounds.y + menuBounds.height + 1);
        }
        await menu.getByText('Especialidades', { exact: true }).click();
        await expect(menu).toBeHidden();
        await expect(page.locator('body')).not.toHaveClass(/overflow-hidden/);
        await page.locator('#mobileMenuToggle').click();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
      }

      await page.locator('#carouselNext').click();
      await expect.poll(() => page.locator('#carouselTrack').evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
      await page.locator('#carouselPrev').click();
      await expect.poll(() => page.locator('#carouselTrack').evaluate(el => el.scrollLeft)).toBeLessThan(6);
      await page.locator('[data-carousel-target="12"]').click();
      await expect.poll(() => page.locator('#carouselTrack').evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
      await page.waitForTimeout(1000);
      await noPageOverflow(page);

      await page.locator('#appointmentForm button[type="submit"]').click();
      await expect(page.locator('#serviceError')).toBeVisible();
      expect(context.pages()).toHaveLength(1);
      await page.locator('#customSelectTrigger').click();
      await expect(page.locator('#customSelectDropdown')).toBeVisible();
      await insideViewport(page.locator('#customSelectDropdown'), page);
      const list = await page.locator('#customSelectDropdown').boundingBox();
      const card = await page.locator('.appointment-card').boundingBox();
      expect(list.y + list.height).toBeLessThanOrEqual(card.y + card.height);
      await page.getByRole('option', { name: 'Restabelecimento de Benefício Cessado', exact: true }).click();
      await expect(page.locator('#customSelectLabel')).toHaveText('Restabelecimento de Benefício Cessado');
      await expect(page.locator('#serviceError')).toBeHidden();
      await noPageOverflow(page);

      // Let the real click open a new tab, but intercept the destination: no message is sent.
      await context.route('https://wa.me/**', route => route.fulfill({ status: 200, contentType: 'text/plain', body: 'WhatsApp destination verified by local test.' }));
      const popupPromise = context.waitForEvent('page');
      await page.locator('#appointmentForm button[type="submit"]').click();
      const popup = await popupPromise;
      await popup.waitForLoadState();
      const destination = new URL(popup.url());
      expect(destination.origin + destination.pathname).toBe('https://wa.me/5562982370184');
      expect(destination.searchParams.get('text')).toBe('Olá, Dra. Letícia! Gostaria de agendar um atendimento sobre Restabelecimento de Benefício Cessado.');
      expect(await popup.evaluate(() => window.opener)).toBeNull();
      await popup.close();
      await page.locator('#agendamento').screenshot({ path: testInfo.outputPath('appointment.png') });

      const questions = page.locator('.faq-item summary');
      await questions.nth(0).click();
      await expect(page.locator('.faq-item[open]')).toHaveCount(1);
      await questions.nth(1).click();
      await expect(page.locator('.faq-item[open]')).toHaveCount(1);
      await page.locator('footer').scrollIntoViewIfNeeded();
      await page.waitForTimeout(1100);
      await insideViewport(page.locator('.wa-float-btn'), page);
      await noPageOverflow(page);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(600);
      await page.screenshot({ path: testInfo.outputPath('page.png'), fullPage: true });
      const sampledOverflow = await page.evaluate(() => { clearInterval(window.__overflowTimer); return window.__overflowSamples; });
      expect(sampledOverflow).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}

test('reduced motion and mobile-to-desktop menu resize', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('#siteLoader')).toHaveCount(0);
  await page.locator('#mobileMenuToggle').click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('body')).not.toHaveClass(/overflow-hidden/);
  await expect(page.locator('#mobileMenu')).toBeHidden();
  await expect(page.locator('#mobileMenuToggle')).toHaveAttribute('aria-expanded', 'false');
  await noPageOverflow(page);
  expect(await page.locator('.marquee-content').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
});
