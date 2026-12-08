import { expect, test } from '@playwright/test';

test('home paints and shows a loading bar before the 3D engine arrives', async ({
  page,
  browserName,
}, info) => {
  let release = () => {};
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  let engineRequested = false;
  await page.route('**/race-engine.js', async (route) => {
    engineRequested = true;
    await ready;
    await route.continue();
  });
  await page.route('**/api/trpc/**', (route) =>
    route.fulfill({ status: 503, json: {} })
  );
  try {
    await page.goto('/game.html', { waitUntil: 'commit' });
    await expect.poll(() => engineRequested).toBe(true);
    await expect(page.locator('.start-wordmark')).toBeVisible();
    await expect(page.locator('.course-loading progress')).toBeVisible();
    await expect(page.locator('#start-button')).toBeHidden();
    // WebKit's screenshot waits for outstanding module loads, which this test
    // deliberately holds. The visible DOM assertions above still run there.
    if (browserName === 'chromium')
      await page.screenshot({
        path: info.outputPath('home-before-engine.png'),
      });
  } finally {
    release();
  }
  await expect(page.locator('#start-button')).toBeEnabled();
  await expect(page.locator('.course-loading')).toBeHidden();
  await expect(page.locator('#race')).toHaveAttribute('data-car-art', 'kenney');
  await page.screenshot({ path: info.outputPath('home-car-ready.png') });
});
