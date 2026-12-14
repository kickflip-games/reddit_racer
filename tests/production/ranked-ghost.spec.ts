import { test, expect, type Page } from '@playwright/test';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
} from '../../src/shared/daily-challenge';
import { generateElevatedCircuit } from '../../src/shared/elevated-generator';
import { traceVerifiedReplay } from '../../src/server/core/ranked-ghost';
import { parseRankedSubmission } from '../../src/shared/ranked-race';
import { runReplay } from '../../src/shared/replay';
const noon = Date.parse('2026-11-30T12:00:00Z');
const generated = generateElevatedCircuit('showcase-3');
const replay = generated.quality.fastReplay!;
const fixture = createDailyChallengeRecord({
  subredditId: 't5_ghost',
  day: '2026-11-30',
  createdAtMs: noon,
  requestedSeed: 'showcase-3',
  generated,
});
async function launch(page: Page, nearMidnight = false, signedOut = false) {
  const course = await fixture;
  const serverNow = nearMidnight ? course.endsAtMs - 60000 : noon;
  let starts = 0,
    submits = 0,
    ghostReads = 0,
    tamper = false,
    available = true;
  await page.addInitScript(() => {
    Object.defineProperty(window, 'devvit', {
      configurable: true,
      value: {
        context: {
          postId: 't3_ghost',
          postData: { challengeDay: '2026-11-30' },
        },
        entrypoints: { game: location.origin + '/game.html' },
        webViewMode: 1,
      },
    });
    window.addEventListener('message', (e) => {
      if (e.data?.immersiveMode?.entryUrl)
        document.documentElement.dataset.expanded =
          e.data.immersiveMode.entryUrl;
    });
  });
  await page.route('**/api/trpc/**', (r) =>
    r.fulfill({ status: 503, json: { error: 'mock-only' } })
  );
  await page.route('**/api/trpc/dailyChallenge*', (r) =>
    r.fulfill({
      json: { result: { data: dailyChallengeView(course, serverNow) } },
    })
  );
  await page.route('**/api/trpc/getLeaderboard*', (r) =>
    r.fulfill({
      json: {
        result: {
          data: {
            challengeId: course.id,
            challengeHash: course.challengeHash,
            day: course.day,
            simulationHz: 120,
            serverNowMs: serverNow,
            retainedUntilMs: course.endsAtMs + 86400000,
            status: 'available',
            viewer: signedOut ? 'signed-out' : 'signed-in',
            top: [],
            me: null,
            nearby: [],
            outcome: null,
          },
        },
      },
    })
  );
  await page.route('**/api/trpc/leaderGhost*', (r) => {
    ghostReads++;
    const ghost = traceVerifiedReplay(course, replay);
    return r.fulfill({
      json: {
        result: {
          data: available
            ? { ...ghost, ...(tamper ? { trackHash: '0'.repeat(64) } : {}) }
            : null,
        },
      },
    });
  });
  await page.route('**/api/trpc/startRankedRace*', (r) =>
    signedOut
      ? r.fulfill({
          status: 401,
          json: {
            error: {
              code: -32001,
              message: 'Sign in',
              data: { code: 'UNAUTHORIZED', httpStatus: 401 },
            },
          },
        })
      : r.fulfill({
          json: {
            result: {
              data: {
                sessionId: `00000000-0000-4000-8000-${String(++starts).padStart(12, '0')}`,
                challengeId: course.id,
                challengeHash: course.challengeHash,
                trackHash: course.trackHash,
                simulationVersion: course.simulationVersion,
                handlingVersion: course.handlingVersion,
                serverNowMs: serverNow,
                expiresAtMs: Math.min(
                  serverNow + 300000,
                  course.endsAtMs + 180000
                ),
              },
            },
          },
        })
  );
  await page.route('**/api/trpc/submitRun*', (r) => {
    submits++;
    const input = parseRankedSubmission(r.request().postDataJSON());
    const result = runReplay(course.track, input.replay);
    expect(input.replay).toEqual(replay);
    return r.fulfill({
      json: {
        result: {
          data: {
            sessionId: input.sessionId,
            challengeId: course.id,
            challengeHash: course.challengeHash,
            finishTicks: result.finishTicks,
            simulationHz: 120,
            finishTimeMs: (result.finishTicks / 120) * 1000,
            verifiedAtMs: serverNow + 60000,
          },
        },
      },
    });
  });
  await page.clock.install({ time: new Date(noon) });
  // Bound presentation work in UI fixtures; the actual simulation/replay stays
  // at 120 Hz. Input, finish ticks and ghost timing are still asserted exactly.
  await page.addInitScript(() => {
    window.requestAnimationFrame = (callback) =>
      window.setTimeout(() => callback(performance.now()), 50);
    window.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
  });
  await page.goto('/splash.html');
  await page.locator('#start-button').click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-expanded',
    /game.html/
  );
  const url = await page.locator('html').getAttribute('data-expanded');
  if (!url) throw Error('No native expanded request');
  await page.goto(url);
  await expect(page.locator('#race')).toHaveAttribute('data-car-load', 'ready');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  return {
    course,
    starts: () => starts,
    submits: () => submits,
    ghostReads: () => ghostReads,
    tamper: () => (tamper = true),
    missing: () => (available = false),
  };
}
async function drive(
  page: Page,
  touch: boolean,
  button = '#start-button',
  expectedGhost = false,
  onRacing?: () => void
) {
  await page.locator(button).click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  const epoch = (await page.evaluate(() => performance.now())) + 3000;
  const session = touch ? await page.context().newCDPSession(page) : null;
  const input = async (held: boolean) => {
    if (session) {
      await session.send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: 2,
      });
      await session.send('Input.dispatchTouchEvent', {
        type: held ? 'touchStart' : 'touchEnd',
        // Finish can reveal the results card before touchEnd. Keep the final
        // synthetic tap away from its Practice/Retry buttons in landscape.
        touchPoints: held
          ? [{ x: (page.viewportSize()?.width ?? 393) - 60, y: 90, id: 1 }]
          : [],
      });
    } else if (held) await page.keyboard.down('Space');
    else await page.keyboard.up('Space');
  };
  await input(true);
  await page.clock.runFor(3020);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-ghost-visible',
    String(expectedGhost)
  );
  onRacing?.();
  for (const change of replay.transitions.slice(1)) {
    const now = await page.evaluate(() => performance.now());
    await page.clock.runFor(
      Math.max(0, epoch + (change.tick * 1000) / 120 - now)
    );
    await input(change.held);
  }
  const now = await page.evaluate(() => performance.now());
  await page.clock.runFor(
    Math.max(0, epoch + (replay.endTick * 1000) / 120 - now) + 80
  );
  await input(false);
  await expect(page.locator('#race')).toHaveAttribute('data-phase', 'finished');
  await page.clock.runFor(300);
  await expect(page.locator('#ranked-ghost-choices')).toBeVisible();
  await expect(page.locator('#finish-value')).toHaveText(
    (replay.endTick / 120).toFixed(3)
  );
}
test('daily leader by default, synchronized Settings and results, unchanged timing', async ({
  page,
}, info) => {
  test.setTimeout(360000);
  const mobile = info.project.name === 'mobile-chromium';
  await page.setViewportSize(
    mobile ? { width: 393, height: 851 } : { width: 960, height: 720 }
  );
  const f = await launch(page);
  await expect(page.locator('#ranked-ghost-choices')).toBeHidden();
  await expect(page.locator('#ghost-toggle')).toBeHidden();
  await expect(page.locator('#ranked-ghost-choice')).toHaveValue('leader');
  await page.locator('#race-settings > summary').click();
  await expect(page.locator('#settings-ghost-choice')).toHaveValue('leader');
  await expect(page.locator('#settings-ghost-choice')).toBeInViewport({
    ratio: 1,
  });
  await page.getByRole('button', { name: 'Close settings' }).click();
  await drive(page, mobile, '#start-button', true);
  expect(f.submits()).toBe(1);
  expect(f.ghostReads()).toBe(1);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-ghost-visible',
    'false'
  );
  for (const size of mobile
    ? [
        { width: 320, height: 568 },
        { width: 851, height: 393 },
      ]
    : [
        { width: 960, height: 540 },
        { width: 1280, height: 800 },
      ]) {
    await page.setViewportSize(size);
    await page.clock.runFor(100);
    await expect(page.locator('#ranked-ghost-choice')).toBeInViewport({
      ratio: 1,
    });
    await page.screenshot({
      path: info.outputPath(`ghost-results-${size.width}.png`),
    });
  }
  await page.locator('#race-settings > summary').click();
  await page.locator('#settings-ghost-choice').selectOption('mine');
  await page.getByRole('button', { name: 'Close settings' }).click();
  await expect(page.locator('#ranked-ghost-choice')).toHaveValue('mine');
  await expect(page.locator('#race')).toHaveAttribute('data-phase', 'finished');
  expect(f.starts()).toBe(1);
  await drive(page, mobile, '#retry-button', true);
  expect(f.submits()).toBe(2);
  expect(f.ghostReads()).toBe(1);
  await page.locator('#ranked-ghost-choice').selectOption('leader');
  await expect.poll(f.ghostReads).toBeGreaterThan(0);
  // A leader change/disappearance after admission cannot swap the attempt snapshot.
  await drive(page, mobile, '#retry-button', true, f.missing);
  expect(f.submits()).toBe(3);
  await page.locator('#ranked-ghost-choice').selectOption('off');
  const reads = f.ghostReads();
  await page.locator('#retry-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  await page.keyboard.down('Space');
  await page.clock.runFor(3200);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-ghost-visible',
    'false'
  );
  await page.keyboard.up('Space');
  expect(f.ghostReads()).toBe(reads);
  expect(f.submits()).toBe(3);
});
test('first signed-out daily attempt shows the leader ghost when available', async ({
  page,
}) => {
  const f = await launch(page, false, true);
  await page.locator('#start-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  await page.clock.runFor(3200);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-ghost-visible',
    'true'
  );
  expect(f.ghostReads()).toBe(1);
  expect(f.submits()).toBe(0);
});

test('daily ghost preference survives reload', async ({ page }) => {
  await launch(page);
  await page.locator('#race-settings > summary').click();
  await page.locator('#settings-ghost-choice').selectOption('off');
  await expect(page.locator('#ranked-ghost-choice')).toHaveValue('off');
  await page.reload();
  await expect(page.locator('#race')).toHaveAttribute('data-car-load', 'ready');
  await page.locator('#race-settings > summary').click();
  await expect(page.locator('#settings-ghost-choice')).toHaveValue('off');
});

test('leader geometry is validated, missing or stale trace stays off', async ({
  page,
}) => {
  test.setTimeout(360000);
  const f = await launch(page);
  await drive(page, false, '#start-button', true);
  await page.locator('#ranked-ghost-choice').selectOption('leader');
  await expect.poll(f.ghostReads).toBeGreaterThan(0);
  f.tamper();
  await page.locator('#retry-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  await page.keyboard.down('Space');
  await page.clock.runFor(3200);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-ghost-visible',
    'false'
  );
  await page.keyboard.up('Space');
  expect(f.submits()).toBe(1);
});

test('admitted Leader snapshot survives UTC rollover; Retry on that archived post has no ranked ghost or score write', async ({
  page,
}) => {
  test.setTimeout(360000);
  await page.setViewportSize({ width: 393, height: 851 });
  const f = await launch(page, true);
  await drive(page, true, '#start-button', true);
  const reset = (await page.locator('#daily-reset').textContent()) ?? '';
  const clock = reset.match(/(\d{2}):(\d{2}):(\d{2})/);
  if (!clock) throw Error('No daily countdown: ' + reset);
  const seconds =
    Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  await page.clock.runFor(Math.max(0, seconds - 6) * 1000);
  await page.locator('#ranked-ghost-choice').selectOption('leader');
  await expect.poll(f.ghostReads).toBeGreaterThan(0);
  await drive(page, true, '#retry-button', true);
  await expect(page.locator('#daily-reset')).toContainText(
    'Current race keeps'
  );
  const reads = f.ghostReads();
  await page.locator('#retry-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  await page.clock.runFor(3200);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-ghost-visible',
    'false'
  );
  expect(f.starts()).toBe(2);
  expect(f.submits()).toBe(2);
  expect(f.ghostReads()).toBe(reads);
});

test('a signed-out player gets the leader by default and can switch ghosts without a score write', async ({
  page,
}) => {
  test.setTimeout(180000);
  const f = await launch(page, false, true);
  await expect(page.locator('#ranked-ghost-choices')).toBeHidden();
  await drive(page, false, '#start-button', true);
  expect(f.starts()).toBe(0);
  expect(f.submits()).toBe(0);
  expect(f.ghostReads()).toBe(1);
  await page.locator('#ranked-ghost-choice').selectOption('mine');
  await drive(page, false, '#retry-button', true);
  await page.locator('#ranked-ghost-choice').selectOption('leader');
  await page.locator('#retry-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  await page.clock.runFor(3200);
  await expect(page.locator('#race')).toHaveAttribute(
    'data-ghost-visible',
    'true'
  );
  expect(f.starts()).toBe(0);
  expect(f.submits()).toBe(0);
});
