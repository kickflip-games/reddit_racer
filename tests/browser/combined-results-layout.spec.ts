import { test, expect } from '@playwright/test';
import { waitForSceneAssets } from './scene-ready';
for (const [width, height] of [
  [320, 568],
  [640, 360],
  [851, 393],
  [960, 540],
]) {
  test(`combined Retry ghost and Share controls fit ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: width!, height: height! });
    await page.goto('/game.html?practice=1&word=banana');
    await waitForSceneAssets(page);
    // Presentation fixture only. Real finish/input/score behavior is covered by production-entry races.
    await page.evaluate(() => {
      const el = (id: string) => document.getElementById(id)!;
      el('race').dataset.phase = 'finished';
      el('card').dataset.result = 'true';
      el('card-kicker').textContent = 'Time saved';
      const day = document.querySelector('.challenge-heading');
      if (day instanceof HTMLElement) {
        day.hidden = false;
        day.textContent = '2026-12-01';
      }
      el('card-copy').textContent = '';
      el('start-button').hidden = true;
      el('retry-button').hidden = false;
      el('finish-time').hidden = false;
      el('finish-value').textContent = '27.017';
      el('result-summary').hidden = false;
      el('leaderboard-me').textContent =
        'Time saved · daily position unavailable.';
      el('ranked-ghost-choices').hidden = false;
      el('track-share-controls').hidden = false;
      el('share-track-button').hidden = false;
      el('copy-seed-button').hidden = true;
      el('word-course-open').hidden = true;
      el('practice-button').hidden = false;
    });
    for (const message of [
      '',
      'Applies on Retry.',
      'Leader unavailable.',
      'My best unavailable on this course.',
    ]) {
      await page
        .locator('#ranked-ghost-status')
        .evaluate((el, text) => (el.textContent = text), message);
      for (const id of [
        'retry-button',
        'ranked-ghost-choice',
        'share-track-button',
      ])
        await expect(page.locator('#' + id)).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({
      path: test.info().outputPath('combined-results.png'),
    });
  });
}
