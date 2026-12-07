import { expect, test } from '@playwright/test';
import { waitForSceneAssets } from './scene-ready';

for (const [width, height] of [
  [320, 480],
  [640, 360],
  [960, 720],
]) {
  test(`compact menus stay clear of HUD and settings at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: width!, height: height! });
    await page.goto('/game.html?practice=1&seed=practice-1');
    await waitForSceneAssets(page);
    const card = page.locator('#card');
    await expect(card).toHaveCSS('border-top-right-radius', '0px');
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width!);
    expect(box.y + box.height).toBeLessThanOrEqual(height!);
    for (const id of [
      '#start-button',
      '#practice-button',
      '#daily-history-open',
    ]) {
      await expect(page.locator(id)).toBeInViewport();
    }
    await expect(card.locator('#course-preview svg')).toBeVisible();
    await expect(
      card.getByRole('img', { name: 'Track outline' })
    ).toBeVisible();
    expect(await card.innerText()).not.toMatch(/[↗←→]/);
    for (const selector of ['#race-settings > summary']) {
      const control = (await page.locator(selector).boundingBox())!;
      expect(
        box.x >= control.x + control.width ||
          box.x + box.width <= control.x ||
          box.y >= control.y + control.height ||
          box.y + box.height <= control.y
      ).toBeTruthy();
    }
    await page.locator('#race-settings > summary').click();
    const dialog = page.locator('#settings-dialog');
    expect(
      await dialog.evaluate((e) => e.scrollWidth - e.clientWidth)
    ).toBeLessThanOrEqual(1);
    await page.locator('#settings-close').click();
    await page.locator('#practice-button').click();
    await page.locator('#daily-mode-button').scrollIntoViewIfNeeded();
    await expect(page.locator('#daily-mode-button')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(page.locator('#practice-dialog')).toBeHidden();
    await expect(card).toBeVisible();
    await page.locator('#start-button').click();
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(page.locator('#card-title')).toHaveText('Race interrupted.');
    await expect(page.locator('#card-copy')).toBeEmpty();
    await expect(page.locator('#retry-button')).toBeInViewport();
    await expect(page.locator('#retry-button')).toBeEnabled();
    await page.screenshot({
      path: test.info().outputPath('minimal-interrupted.png'),
    });
  });
}
