import { expect, test } from '@playwright/test';
import { waitForSceneAssets } from './scene-ready';

for (const control of ['ShiftLeft', 'ShiftRight', 'mouse']) {
  test(`${control} drives exactly one complete lap`, async ({ page }) => {
    let writes = 0;
    await page.route('**/api/trpc/submitRun*', (route) => {
      if (route.request().url().includes('/submitRun')) writes++;
      return route.abort();
    });
    await page.clock.install({ time: new Date('2026-11-30T10:00:00Z') });
    await page.goto('/game.html?seed=country-1');
    await expect(page.locator('#start-button')).toBeEnabled();
    await waitForSceneAssets(page);
    await page.clock.pauseAt(new Date('2026-11-30T10:01:00Z'));
    await page.locator('#start-button').click();
    if (control === 'mouse') {
      await page.mouse.move(300, 230);
      await page.mouse.down();
    } else await page.keyboard.down(control);
    await page.clock.runFor(37000);
    await expect(page.locator('#race')).toHaveAttribute(
      'data-phase',
      'finished'
    );
    const finish = await page.locator('#finish-value').textContent();
    await page.clock.runFor(3000);
    await expect(page.locator('#finish-value')).toHaveText(finish ?? '');
    if (control === 'mouse') await page.mouse.up();
    else await page.keyboard.up(control);
    await expect(page.locator('#race')).toHaveAttribute(
      'data-phase',
      'finished'
    );
    expect(writes).toBe(0);
    await page.locator('#retry-button').click();
    await page.clock.runFor(3200);
    await expect(page.locator('#speed')).toHaveText('0');
    await expect(page.locator('#status')).toHaveAttribute('data-held', 'false');
  });
}

test('overlapping keyboard and pointer controls release independently; cancel, menus and blur clear input', async ({
  page,
}) => {
  await page.route('**/api/trpc/submitRun*', (route) => route.abort());
  await page.clock.install({ time: new Date('2026-11-30T10:00:00Z') });
  await page.goto('/game.html?seed=country-1');
  await expect(page.locator('#start-button')).toBeEnabled();
  await waitForSceneAssets(page);
  await page.clock.pauseAt(new Date('2026-11-30T10:01:00Z'));
  await page.locator('#start-button').click();
  await page.clock.runFor(3200);
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('ShiftRight');
  await page.keyboard.down('Space');
  await page.clock.runFor(500);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('Space');
  await expect(page.locator('#status')).toHaveAttribute('data-held', 'true');
  await page.mouse.move(300, 230);
  await page.mouse.down();
  await page.keyboard.up('ShiftRight');
  await expect(page.locator('#status')).toHaveAttribute('data-held', 'true');
  await page.clock.runFor(500);
  const speed = Number(await page.locator('#speed').textContent());
  await page.mouse.up();
  await page.clock.runFor(500);
  await expect(page.locator('#status')).toHaveAttribute('data-held', 'false');
  expect(Number(await page.locator('#speed').textContent())).toBeLessThan(
    speed
  );
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 2,
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 300, y: 230, id: 1 }],
  });
  await expect(page.locator('#status')).toHaveAttribute('data-held', 'true');
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchCancel',
    touchPoints: [],
  });
  await expect(page.locator('#status')).toHaveAttribute('data-held', 'false');
  await page.locator('#race-settings > summary').click();
  await page.keyboard.down('Space');
  await page.keyboard.down('ShiftLeft');
  await expect(page.locator('#status')).toHaveAttribute('data-held', 'false');
  await page.keyboard.up('Space');
  await page.keyboard.up('ShiftLeft');
  if (await page.locator('#settings-close').isVisible())
    await page.locator('#settings-close').click();
  await page.locator('#restart-button').click();
  await page.clock.runFor(3200);
  await page.keyboard.down('ShiftRight');
  await page.clock.runFor(400);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#status')).toHaveAttribute('data-held', 'false');
  await page.keyboard.up('ShiftRight');
  await page.locator('#retry-button').click();
  await page.clock.runFor(3200);
  await expect(page.locator('#speed')).toHaveText('0');
  await expect(page.locator('#status')).toHaveAttribute('data-held', 'false');
});
