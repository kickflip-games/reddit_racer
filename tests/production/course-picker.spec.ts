import { expect, test } from '@playwright/test';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
} from '../../src/shared/daily-challenge';
import { generateMonthlyDailyCourse } from '../../src/shared/monthly-daily-course';

test('random and seeded practice stay separate from Settings and ranked play', async ({
  page,
}, info) => {
  const rankedRequests: string[] = [];
  await page.route('**/api/trpc/**', (route) => {
    if (/startRankedRace|submitRanked/.test(route.request().url()))
      rankedRequests.push(route.request().url());
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/game.html?practice=1&word=banana');
  await expect(page.locator('#start-button')).toBeEnabled();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-word-code',
    'banana'
  );
  await expect(page.locator('#course-preview-route')).toHaveAttribute(
    'd',
    /^M.+Z$/
  );
  await page.locator('#race-settings > summary').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
  await expect(page.locator('#settings-dialog #course-word')).toHaveCount(0);
  await page.locator('#settings-close').click();
  await page
    .getByRole('button', { name: 'Practice tracks', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Practice tracks' });
  await expect(dialog).toBeVisible();
  await expect(page.locator('#course-word')).toBeHidden();
  await page.screenshot({ path: info.outputPath('practice-picker.png') });
  await expect(dialog.locator('select')).toHaveCount(0);
  await expect(
    dialog.getByRole('button', { name: 'Random track' })
  ).toBeVisible();
  await expect(
    dialog.getByText(/Track layout|Load layout|Choose a layout/)
  ).toHaveCount(0);
  await dialog.getByText('Use a seed', { exact: true }).click();
  await page.getByLabel('Track seed').fill('mango');
  await dialog.getByRole('button', { name: 'Load track' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#start-button')).toBeEnabled();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-word-code',
    'mango'
  );
  await expect(page.getByRole('img', { name: 'Track outline' })).toBeVisible();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-play-mode',
    'practice'
  );
  await expect(page.locator('#race')).not.toHaveAttribute('data-challenge-id');
  expect(rankedRequests).toEqual([]);
  await page.screenshot({ path: info.outputPath('seeded-practice-home.png') });
});

test('the home preview uses the posted daily course and survives a trip to practice', async ({
  page,
}, info) => {
  const day = '2026-12-08';
  const requestedSeed = 'daily:t5_kyc33w:2026-12-08';
  const createdAtMs = Date.parse(day + 'T00:05:00Z');
  const record = await createDailyChallengeRecord({
    subredditId: 't5_kyc33w',
    day,
    createdAtMs,
    requestedSeed,
    generated: generateMonthlyDailyCourse(requestedSeed, day),
  });
  const view = dailyChallengeView(record, createdAtMs);
  await page.route('**/api/trpc/**', (route) =>
    route.request().url().includes('dailyChallenge')
      ? route.fulfill({ json: { result: { data: view } } })
      : route.fulfill({ status: 503, json: {} })
  );
  await page.goto('/game.html');
  await expect(page.locator('#start-button')).toBeEnabled();
  await expect(page.getByRole('img', { name: 'Track outline' })).toBeVisible();
  await expect(page.locator('#home-mode')).toBeHidden();
  const outline = page.getByRole('img', { name: 'Track outline' });
  const wordmark = page.getByRole('heading', {
    name: 'The Daily Lap',
    exact: true,
  });
  const [outlineBox, wordmarkBox] = await Promise.all([
    outline.boundingBox(),
    wordmark.boundingBox(),
  ]);
  expect(outlineBox).not.toBeNull();
  expect(wordmarkBox).not.toBeNull();
  expect(outlineBox!.x).toBeGreaterThan(wordmarkBox!.x);
  expect(outlineBox!.y).toBeLessThan(wordmarkBox!.y + wordmarkBox!.height);
  await expect(page.locator('#start-button')).toBeInViewport();
  await expect(page.getByText('Ridge Switchbacks')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('daily-outline-home.png') });
  const originalMap = await page
    .locator('#course-preview-route')
    .getAttribute('d');
  expect(originalMap).toMatch(/^M.+Z$/);
  await page.locator('#practice-button').click();
  await page.locator('#next-practice-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-play-mode',
    'practice'
  );
  await expect(page.locator('#start-button')).toBeEnabled();
  await expect(page.locator('#course-preview-route')).not.toHaveAttribute(
    'd',
    originalMap!
  );
  await page.locator('#practice-button').click();
  await page.locator('#daily-mode-button').click();
  await expect(page.locator('#start-button')).toBeEnabled();
  await expect(page.locator('#course-preview-route')).toHaveAttribute(
    'd',
    originalMap!
  );
  await expect(page.locator('#race')).toHaveAttribute(
    'data-track-hash',
    record.trackHash
  );
});
