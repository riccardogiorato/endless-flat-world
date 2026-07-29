import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Hub tests for /lab/: the index of the isolated engine labs.
 *
 * Hub-only on purpose: these tests never boot the engine, never navigate
 * into a lab, and never require /lab/sky to exist yet. Self-contained too:
 * the shared e2e helpers drive the engine's dev-only `window.__EFW__`
 * interface, which this static index page does not have.
 */

/** The exact labs the hub must list, with the copy each card must carry. */
const EXPECTED_LABS = [
  {
    name: 'Player',
    href: '/lab/player',
    copy: ['movement', 'jumping', 'gravity', 'ground collision', 'camera feel'],
  },
  {
    name: 'Chunks',
    href: '/lab/chunks',
    copy: ['deterministic chunk streaming', 'coordinate rebasing', 'loading', 'unloading'],
  },
  {
    name: 'Sky',
    href: '/lab/sky',
    copy: ['day/night', 'sun', 'lighting', 'fog', 'deterministic stars'],
  },
] as const;

/**
 * Locate a lab card by its heading's exact text, then its enclosing link.
 * Anchoring on the h2 (not the link's accessible name) keeps this robust:
 * the accessible name is the card's full text, other cards' copy may mention
 * e.g. "player", and interpolating lab names into a regex would be brittle.
 */
function labCard(page: Page, name: string): Locator {
  return page
    .getByRole('heading', { level: 2, name, exact: true })
    .locator('xpath=ancestor::a[1]');
}

/** The hub's four links in keyboard (DOM) order: game link, then the cards. */
function hubLinksInTabOrder(page: Page): { label: string; locator: Locator }[] {
  return [
    { label: 'Back to the game link', locator: page.getByRole('link', { name: '← Back to the game' }) },
    ...EXPECTED_LABS.map((lab) => ({ label: `${lab.name} card`, locator: labCard(page, lab.name) })),
  ];
}

/**
 * Assert the focused element renders a visible focus indicator: computed
 * outline style is not `none`, its width is non-zero, and its color is not
 * fully transparent. Computed styles (not the stylesheet) are what render.
 */
async function expectVisibleFocusIndicator(locator: Locator, label: string): Promise<void> {
  const outline = await locator.evaluate((el) => {
    const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(el);
    return { outlineStyle, outlineWidth, outlineColor };
  });
  expect(outline.outlineStyle, `${label}: focus indicator must not be outline-style: none`).not.toBe(
    'none',
  );
  const width = Number.parseFloat(outline.outlineWidth);
  expect(width, `${label}: focus indicator must have a non-zero outline width`).toBeGreaterThan(0);
  if (outline.outlineColor.startsWith('rgba')) {
    const alpha = Number(/[\d.]+(?=\)$)/.exec(outline.outlineColor)?.[0]);
    expect(alpha, `${label}: focus indicator must not be fully transparent`).toBeGreaterThan(0);
  }
}

test.describe('lab index hub', () => {
  const pageErrors: string[] = [];

  test.beforeEach(async ({ page }) => {
    pageErrors.length = 0;
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    await page.goto('/lab/');
  });

  test.afterEach(async () => {
    expect(pageErrors, `page errors on /lab/:\n${pageErrors.join('\n')}`).toEqual([]);
  });

  test('has the lab title and a top-level heading', async ({ page }) => {
    await expect(page).toHaveTitle(/^lab — endless-flat-world$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Engine labs' })).toBeVisible();
  });

  test('redirects the extensionless /lab route to the hub', async ({ page }) => {
    await page.goto('/lab');
    await expect(page).toHaveURL(/\/lab\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Engine labs' })).toBeVisible();
  });

  test('lists exactly the three lab links with hrefs and verification copy', async ({ page }) => {
    const cards = page.getByRole('listitem').getByRole('link');
    await expect(cards, 'the hub must list exactly three lab cards').toHaveCount(3);

    for (const lab of EXPECTED_LABS) {
      const card = labCard(page, lab.name);
      await expect(card, `${lab.name} card must be visible`).toBeVisible();
      await expect(card, `${lab.name} card must link to ${lab.href}`).toHaveAttribute(
        'href',
        lab.href,
      );
      for (const phrase of lab.copy) {
        await expect(
          card,
          `${lab.name} card must state what it isolates/verifies ("${phrase}")`,
        ).toContainText(phrase, { ignoreCase: true });
      }
      // Every card must tell the reviewer what to check, not just what it is.
      await expect(card, `${lab.name} card must carry verification copy`).toContainText('Verify:');
    }
  });

  test('links back to the actual game at /', async ({ page }) => {
    const gameLink = page.getByRole('link', { name: '← Back to the game' });
    await expect(gameLink).toBeVisible();
    await expect(gameLink).toHaveAttribute('href', '/');

    // The link really is the game: following it lands exactly on the
    // configured base origin root — not on any nested trailing-slash path.
    await gameLink.click();
    await expect(page).toHaveURL('/');
    await expect(page).toHaveTitle(/^endless-flat-world$/);
    await expect(page.locator('canvas#app')).toBeVisible();
    await expect
      .poll(
        () => page.evaluate(() => window.__EFW__?.isSceneReady() ?? false),
        { timeout: 30_000, message: 'the actual game scene did not become ready' },
      )
      .toBe(true);
  });

  test('exposes no other links than the three labs and the game', async ({ page }) => {
    await expect(page.getByRole('link')).toHaveCount(EXPECTED_LABS.length + 1);
  });

  test('Tab focuses the game link, then Player, Chunks, Sky — each with a visible focus ring', async ({
    page,
  }) => {
    for (const { label, locator } of hubLinksInTabOrder(page)) {
      await page.keyboard.press('Tab');
      // toBeFocused asserts the element is document.activeElement.
      await expect(locator, `Tab must focus the ${label} (document.activeElement)`).toBeFocused();
      await expectVisibleFocusIndicator(locator, label);
    }
  });

  test('has no horizontal overflow at phone width and keeps all four links usable', async ({
    page,
  }) => {
    // Representative phone width (e.g. iPhone SE / common Android).
    await page.setViewportSize({ width: 360, height: 740 });

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(
      metrics.scrollWidth,
      `page must not overflow horizontally (scrollWidth ${metrics.scrollWidth} > clientWidth ${metrics.clientWidth})`,
    ).toBeLessThanOrEqual(metrics.clientWidth);

    for (const { label, locator } of hubLinksInTabOrder(page)) {
      await expect(locator, `${label} must stay visible at 360px width`).toBeVisible();
      const box = await locator.boundingBox();
      expect(box, `${label} must have a layout box`).not.toBeNull();
      expect(box!.x, `${label} must not be clipped on the left`).toBeGreaterThanOrEqual(0);
      expect(
        box!.x + box!.width,
        `${label} must not overflow the 360px viewport on the right`,
      ).toBeLessThanOrEqual(360);
    }
  });

  test('noscript fallback keeps the actual game reachable without JavaScript', async ({
    browser,
    baseURL,
  }) => {
    // The hub renders via JS; with JS disabled the noscript fallback must
    // still offer a navigable link to the actual game.
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
    const noJsPage = await context.newPage();
    try {
      await noJsPage.goto('/lab/');
      const gameLink = noJsPage.getByRole('link', { name: '/' });
      await expect(gameLink, 'noscript fallback must render a link to the game').toBeVisible();
      await expect(gameLink).toHaveAttribute('href', '/');
    } finally {
      await context.close();
    }
  });
});
