import { expect, test, type Page } from '@playwright/test';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
} from '../../src/shared/daily-challenge';
import { generateElevatedCircuit } from '../../src/shared/elevated-generator';
import { createMinimapGeometry } from '../../src/client/circuit-minimap';
import { createSimulationDriver } from '../../src/client/simulation-driver';
import { generateWordPracticeCourse } from '../../src/client/practice-course';
import { createTrackShare } from '../../src/shared/track-share';
import type { Track } from '../../src/shared/track';

const noon = Date.parse('2026-11-20T12:00:00Z');
const stored = createDailyChallengeRecord({
  subredditId: 't5_share',
  day: '2026-11-19',
  createdAtMs: noon - 86400000,
  requestedSeed: 'country-1',
  generated: generateElevatedCircuit('country-1'),
});
async function host(page: Page, raw?: string) {
  const record = await stored;
  await page.addInitScript(
    ({ raw, day, hash }) => {
      Object.defineProperty(window, 'devvit', {
        configurable: true,
        value: {
          context: {
            postId: 't3_olderdaily',
            postData: { challengeDay: day, challengeHash: hash },
          },
          entrypoints: { game: location.origin + '/game.html' },
          webViewMode: 1,
          ...(location.pathname.includes('splash') && raw
            ? { share: { userData: raw } }
            : {}),
        },
      });
      window.addEventListener('message', (event) => {
        if (event.data?.share)
          document.documentElement.dataset.share = JSON.stringify(
            event.data.share
          );
        if (event.data?.immersiveMode?.entryUrl)
          document.documentElement.dataset.expanded =
            event.data.immersiveMode.entryUrl;
      });
    },
    { raw, day: record.day, hash: record.challengeHash }
  );
  await page.route('**/api/trpc/**', (route) =>
    route.fulfill({ status: 503, json: { error: 'local readonly fixture' } })
  );
  await page.route('**/api/trpc/dailyChallenge*', (route) =>
    route.fulfill({
      json: { result: { data: dailyChallengeView(record, noon) } },
    })
  );
  return record;
}
async function inlinePlay(page: Page) {
  await page.goto('/splash.html');
  await expect(page.locator('#post-circuit-preview')).toHaveAttribute(
    'data-state',
    'ready'
  );
  const map = (await page.locator('#post-circuit-preview').boundingBox())!;
  const play = (await page.locator('#start-button').boundingBox())!;
  expect(map.y + map.height).toBeLessThanOrEqual(play.y);
  await page.locator('#start-button').click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-expanded',
    /game.html/
  );
  const url = await page.locator('html').getAttribute('data-expanded');
  if (!url) throw Error('Missing native expansion request');
  // The mock Reddit host loads the requested entry, keeping same-post storage.
  await page.goto(url);
  await expect(page.locator('#race')).toHaveAttribute('data-car-load', 'ready');
}
async function finish(page: Page, track: Track) {
  const driver = createSimulationDriver(track);
  driver.start(0);
  driver.setInput(true, 0);
  let ms = 0;
  while (driver.active && ms < 120000) {
    ms += 1000 / 120;
    driver.advance(ms);
  }
  expect(driver.raceState.phase).toBe('finished');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.locator('#start-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 2,
  });
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 180, y: 240, id: 1 }],
  });
  await page.clock.runFor(ms + 3100);
  await expect(page.locator('#race')).toHaveAttribute('data-phase', 'finished');
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await page.clock.runFor(300);
  await expect(page.locator('#finish-value')).toHaveText(
    (driver.state.finishedTick! / 120).toFixed(3).padStart(6, '0')
  );
}
for (const [width, height] of [
  [640, 320],
  [320, 280],
  [393, 851],
]) {
  test(`post-bound preview above Play fits ${width}x${height} after UTC rollover`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: width!, height: height! });
    const record = await host(page);
    const requests: string[] = [];
    page.on('request', (r) => {
      if (/\.glb|colormap|submitRun|startRankedRace/.test(r.url()))
        requests.push(r.url());
    });
    await page.goto('/splash.html');
    const preview = page.locator('#post-circuit-preview');
    await expect(preview).toHaveAttribute('data-state', 'ready');
    await expect(preview).toHaveAttribute('data-track-hash', record.trackHash);
    await expect(page.locator('#splash-date')).toHaveText(
      '2026-11-19 · UTC CIRCUIT'
    );
    await expect(preview.locator('path').first()).toHaveAttribute(
      'd',
      createMinimapGeometry(record.track).path
    );
    const b = (await page.locator('#start-button').boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(height!);
    expect(b.x + b.width).toBeLessThanOrEqual(width!);
    const map = (await preview.boundingBox())!;
    expect(map.y + map.height).toBeLessThanOrEqual(b.y);
    expect(requests).toEqual([]);
    await page.screenshot({
      path: `test-results/post-preview-${width}x${height}.png`,
    });
  });
}
test('older daily result shares its dated post with no seed payload; recipient Play retains the course hash', async ({
  page,
}) => {
  test.setTimeout(360000);
  await page.setViewportSize({ width: 393, height: 851 });
  const record = await host(page);
  let writes = 0;
  page.on('request', (r) => {
    if (/submitRun|startRankedRace|post-create/.test(r.url())) writes++;
  });
  await page.clock.install({ time: new Date(noon) });
  await inlinePlay(page);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-track-hash',
    record.trackHash
  );
  await finish(page, record.track);
  for (const size of [
    { width: 393, height: 851 },
    { width: 851, height: 393 },
  ]) {
    await page.setViewportSize(size);
    await page.clock.runFor(200);
    await expect(
      page.getByRole('button', { name: 'Share track', exact: true })
    ).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: `test-results/daily-share-result-${size.width}.png`,
      animations: 'disabled',
    });
  }
  await expect(
    page.getByRole('button', { name: 'Share track', exact: true })
  ).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Share track', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-share',
    /olderdaily/
  );
  const payload = JSON.parse(
    (await page.locator('html').getAttribute('data-share'))!
  );
  expect(payload.url).toContain('olderdaily');
  expect(payload.userData).toBeUndefined();
  expect(payload.text).toContain('2026-11-19');
  await inlinePlay(page);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-track-hash',
    record.trackHash
  );
  expect(writes).toBe(0);
});
test('seeded start and completed results share the same immutable course through inline Play on narrow Android', async ({
  page,
}) => {
  test.setTimeout(360000);
  await page.setViewportSize({ width: 320, height: 568 });
  const course = await generateWordPracticeCourse('banana');
  const raw = JSON.stringify(await createTrackShare('banana', course.track));
  await host(page, raw);
  await page.clock.install({ time: new Date(noon) });
  await inlinePlay(page);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-track-hash',
    course.trackHash
  );
  await expect(
    page.getByRole('button', { name: 'Share track', exact: true })
  ).toBeInViewport({ ratio: 1 });
  await page.locator('html').evaluate((el) => {
    delete el.dataset.share;
  });
  await page.getByRole('button', { name: 'Share track', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-share', /userData/);
  expect(
    JSON.parse((await page.locator('html').getAttribute('data-share'))!)
      .userData
  ).toBe(raw);
  await finish(page, course.track);
  await page.clock.setSystemTime(new Date(noon + 86400000));
  for (const size of [
    { width: 320, height: 568 },
    { width: 851, height: 393 },
  ]) {
    await page.setViewportSize(size);
    await page.clock.runFor(200);
    await expect(
      page.getByRole('button', { name: 'Share track', exact: true })
    ).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: `test-results/share-result-${size.width}.png`,
      animations: 'disabled',
    });
  }
  await page.locator('html').evaluate((el) => {
    delete el.dataset.share;
  });
  await page.getByRole('button', { name: 'Share track', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-share', /userData/);
  expect(
    JSON.parse((await page.locator('html').getAttribute('data-share'))!)
      .userData
  ).toBe(raw);
  await inlinePlay(page);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-track-hash',
    course.trackHash
  );
});
