import { expect, test } from '@playwright/test';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
} from '../../src/shared/daily-challenge';
import { generateMonthlyDailyCourse } from '../../src/shared/monthly-daily-course';

test('practice layouts and seed entry stay separate from Settings and ranked play', async ({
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
  await expect(page.locator('#course-preview-name')).toHaveText('banana');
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
  await page.getByLabel('Track layout').selectOption('braided-bridges');
  await page.getByRole('button', { name: 'Load layout' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#start-button')).toBeEnabled();
  await expect(page.locator('#course-preview-name')).toHaveText(
    'Braided Bridges'
  );
  await expect(page.locator('#course-preview-bridges path')).not.toHaveCount(0);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-play-mode',
    'practice'
  );
  await expect(page.locator('#race')).not.toHaveAttribute('data-challenge-id');
  expect(rankedRequests).toEqual([]);
  await page.screenshot({ path: info.outputPath('braided-bridges-home.png') });
});

test('the home preview uses the posted daily course and survives a trip to practice', async ({
  page,
}) => {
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
  await expect(page.locator('#course-preview-name')).toHaveText(
    'Ridge Switchbacks'
  );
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
