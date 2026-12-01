import { test, expect, type Page } from '@playwright/test';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
} from '../../src/shared/daily-challenge';
import {
  generateMixedDailyCourse,
  mixedDailyFamily,
} from '../../src/shared/mixed-daily-course';
import type { Replay } from '../../src/shared/replay';
import type { DailyChallengeRecord } from '../../src/shared/daily-challenge';
import { traceVerifiedReplay } from '../../src/server/core/ranked-ghost';
import { parseRankedSubmission } from '../../src/shared/ranked-race';
import { runReplay } from '../../src/shared/replay';
let noon: number;
let replay: Replay;
let fixture: Promise<DailyChallengeRecord>;
async function launch(page: Page, nearMidnight = false) {
  const course = await fixture;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const serverNow = nearMidnight ? course.endsAtMs - 60000 : noon;
  let starts = 0,
    submits = 0,
    ghostReads = 0,
    tamper = false,
    available = true;
  await page.addInitScript((day) => {
    Object.defineProperty(window, 'devvit', {
      configurable: true,
      value: {
        context: {
          postId: 't3_ghost',
          postData: { challengeDay: day },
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
  }, course.day);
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
            viewer: 'signed-in',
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
    r.fulfill({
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
            expiresAtMs: Math.min(serverNow + 300000, course.endsAtMs + 180000),
          },
        },
      },
    })
  );
  await page.route('**/api/trpc/submitRun*', (r) => {
    submits++;
    const input = parseRankedSubmission(r.request().postDataJSON());
    const result = runReplay(course.track, input.replay);
    expect(result.finishTicks).toBe(replay.endTick);
    // Native input is held through the countdown; quality fixtures start at tick zero.
    expect(input.replay.transitions.slice(1)).toEqual(
      replay.transitions.slice(1)
    );
    expect(input.replay.transitions[0]?.held).toBe(true);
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
  // Emulated 20 Hz presentation; inputs still drive the unchanged 120 Hz simulation.
  await page.addInitScript(() => {
    window.requestAnimationFrame = (callback) =>
      window.setTimeout(() => callback(performance.now()), 50);
    window.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
  });
  await page.goto('/splash.html');
  await page.screenshot({ path: test.info().outputPath('inline-launch.png') });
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
    errors,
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
        touchPoints: held ? [{ x: 180, y: 240, id: 1 }] : [],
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
  let captured = false;
  for (const change of replay.transitions.slice(1)) {
    const now = await page.evaluate(() => performance.now());
    await page.clock.runFor(
      Math.max(0, epoch + (change.tick * 1000) / 120 - now)
    );
    if (!captured && change.tick > replay.endTick * 0.35) {
      await page.screenshot({ path: test.info().outputPath('racing.png') });
      captured = true;
    }
    await input(change.held);
  }
  const now = await page.evaluate(() => performance.now());
  await page.clock.runFor(
    Math.max(0, epoch + (replay.endTick * 1000) / 120 - now) + 80
  );
  await page.screenshot({
    path: test.info().outputPath('race-finish-crossing.png'),
  });
  await input(false);
  await expect(page.locator('#race')).toHaveAttribute('data-phase', 'finished');
  await page.clock.runFor(300);
  await expect(page.locator('#ranked-ghost-choices')).toBeVisible();
  await expect(page.locator('#finish-value')).toHaveText(
    (replay.endTick / 120).toFixed(3)
  );
}

for (const day of [
  '2026-12-07',
  '2026-12-08',
  '2026-12-09',
  '2026-12-10',
  '2026-12-12',
  '2026-12-13',
]) {
  test(`mixed daily native Play and one verified lap: ${day} ${mixedDailyFamily(day)}`, async ({
    page,
  }, info) => {
    test.setTimeout(240000);
    let generated;
    const seed = `daily:t5_kyc33w:${day}`;
    try {
      generated = generateMixedDailyCourse(seed, day);
    } catch {
      generated = generateMixedDailyCourse(seed, day, true);
    }
    if (!generated.quality.fastReplay) throw Error('No accepted replay');
    replay = generated.quality.fastReplay;
    noon = Date.parse(`${day}T12:00:00Z`);
    fixture = createDailyChallengeRecord({
      subredditId: 't5_ghost',
      day,
      createdAtMs: noon,
      requestedSeed: seed,
      generated,
    });
    const mobile = info.project.name === 'mobile-chromium';
    const f = await launch(page);
    await expect(page.locator('#race')).toHaveAttribute(
      'data-track-hash',
      f.course.trackHash
    );
    await page.screenshot({ path: info.outputPath('start.png') });
    await drive(page, mobile);
    expect(f.submits()).toBe(1);
    expect(f.errors).toEqual([]);
    await page.keyboard.down('Space');
    await page.clock.runFor(2000);
    await expect(page.locator('#race')).toHaveAttribute(
      'data-phase',
      'finished'
    );
    expect(f.starts()).toBe(1);
    expect(f.submits()).toBe(1);
    await page.keyboard.up('Space');
    for (const size of mobile
      ? [
          { width: 393, height: 851 },
          { width: 851, height: 393 },
        ]
      : [{ width: 960, height: 540 }]) {
      await page.setViewportSize(size);
      await page.clock.runFor(100);
      await expect(page.locator('#retry-button')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('#ranked-ghost-choice')).toBeInViewport({
        ratio: 1,
      });
      await page.screenshot({
        path: info.outputPath(`result-${size.width}.png`),
      });
    }
  });
}
