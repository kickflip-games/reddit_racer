import { test, expect, type Page } from '@playwright/test';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
} from '../../src/shared/daily-challenge';
import { generateCurrentDailyCircuit } from '../../src/shared/braking-course-generator';
import type { LeaderboardView } from '../../src/shared/leaderboard';
import { parseRankedSubmission } from '../../src/shared/ranked-race';
import { runReplay } from '../../src/shared/replay';
const day = '2026-12-03';
const noon = Date.parse(`${day}T12:00:00Z`);
const seed = `daily:t5_kyc33w:${day}`;
const generated = generateCurrentDailyCircuit(seed);
const replay = generated.quality.fastReplay!;
const fixture = createDailyChallengeRecord({
  subredditId: 't5_ghost',
  day,
  createdAtMs: noon,
  requestedSeed: seed,
  generated,
});
type Scenario = 'pb' | 'non-pb' | 'failed' | 'pending' | 'practice';
async function launch(page: Page, scenario: Scenario) {
  const course = await fixture;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const serverNow = noon;
  let starts = 0,
    submits = 0,
    ghostReads = 0;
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
  await page.route('**/api/trpc/getLeaderboard*', (r) => {
    const best = replay.endTick - (scenario === 'non-pb' ? 120 : 0);
    const me = {
      username: 'QA Driver',
      finishTicks: best,
      rank: 1,
      isSelf: true,
    };
    const view: LeaderboardView = {
      challengeId: course.id,
      challengeHash: course.challengeHash,
      day: course.day,
      simulationHz: 120,
      serverNowMs: serverNow,
      retainedUntilMs: course.endsAtMs + 90 * 86400000,
      status: 'available',
      viewer: scenario === 'practice' ? 'signed-out' : 'signed-in',
      top: [
        { ...me, isSelf: scenario !== 'practice' },
        {
          username: 'QA Rival',
          finishTicks: best + 120,
          rank: 2,
          isSelf: false,
        },
      ],
      me: scenario === 'practice' ? null : me,
      nearby: scenario === 'practice' ? [] : [me],
      outcome:
        submits > 0 && (scenario === 'pb' || scenario === 'non-pb')
          ? {
              sessionId: `00000000-0000-4000-8000-${String(starts).padStart(12, '0')}`,
              previousBestTicks: scenario === 'non-pb' ? best : best + 60,
              personalBestTicks: best,
              isPersonalBest: scenario === 'pb',
              improvementTicks: scenario === 'pb' ? 60 : 0,
            }
          : null,
    };
    return r.fulfill({ json: { result: { data: view } } });
  });
  await page.route('**/api/trpc/leaderGhost*', (r) => {
    ghostReads++;
    return r.fulfill({ json: { result: { data: null } } });
  });
  await page.route('**/api/trpc/startRankedRace*', (r) =>
    scenario === 'practice'
      ? r.fulfill({
          status: 401,
          json: {
            error: {
              message: 'Mock signed out',
              code: -32001,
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
  await page.route('**/api/trpc/submitRun*', async (r) => {
    submits++;
    const input = parseRankedSubmission(r.request().postDataJSON());
    const result = runReplay(course.track, input.replay);
    expect(result.finishTicks).toBe(replay.endTick);
    // Native input is held through the countdown; quality fixtures start at tick zero.
    expect(input.replay.transitions.slice(1)).toEqual(
      replay.transitions.slice(1)
    );
    expect(input.replay.transitions[0]?.held).toBe(true);
    if (scenario === 'pending') {
      await new Promise<void>(() => {});
      return;
    }
    if (scenario === 'failed')
      return r.fulfill({
        status: 400,
        json: {
          error: {
            message: 'Mock rejected',
            code: -32600,
            data: { code: 'BAD_REQUEST', httpStatus: 400 },
          },
        },
      });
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
  };
}
async function drive(page: Page, touch: boolean) {
  await page.locator('#start-button').click();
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
    'false'
  );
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

  await expect(page.locator('#finish-value')).toHaveText(
    (replay.endTick / 120).toFixed(3)
  );
}

for (const scenario of [
  'pb',
  'non-pb',
  'failed',
  'pending',
  'practice',
] satisfies Scenario[]) {
  test(`compact results: ${scenario}`, async ({ page }, info) => {
    test.skip(
      process.env.RESULTS_BASELINE === '1' && scenario !== 'pb',
      'Before capture only'
    );
    test.setTimeout(240000);
    const mobile = info.project.name === 'mobile-chromium';
    const f = await launch(page, scenario);
    await drive(page, mobile);
    expect(f.submits()).toBe(scenario === 'practice' ? 0 : 1);
    expect(f.errors).toEqual([]);
    if (scenario === 'pb' || scenario === 'non-pb')
      await expect(page.locator('#leaderboard')).toHaveAttribute(
        'data-state',
        'ready'
      );
    if (process.env.RESULTS_BASELINE !== '1') {
      await expect(page.locator('#ranked-ghost-choice')).toHaveValue('leader');
      if (mobile) await expect(page.locator('#card-title')).not.toBeFocused();
      if (scenario === 'pb' || scenario === 'non-pb') {
        await expect(page.locator('#result-rank')).toHaveText('#1');
        await expect(page.locator('#result-rank-label')).toHaveText(
          scenario === 'pb' ? 'today' : 'best rank'
        );
        await expect(page.locator('#leaderboard-me')).toBeEmpty();
        await expect(page.locator('#leaderboard-outcome')).toHaveText(
          scenario === 'pb' ? '0.500s faster' : '+1.000s from best'
        );
      } else {
        await expect(page.locator('#result-position')).toBeHidden();
        await expect(page.locator('#card-kicker')).not.toHaveText(
          'Personal best'
        );
      }
    }
    for (const size of [
      { width: 320, height: 568 },
      { width: 393, height: 700 },
      { width: 851, height: 393 },
      { width: 960, height: 540 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(size);
      await page.clock.runFor(100);
      await page.screenshot({
        path: info.outputPath(`result-${size.width}x${size.height}.png`),
      });
      if (process.env.RESULTS_BASELINE !== '1') {
        await expect(page.locator('#retry-button')).toBeInViewport({
          ratio: 1,
        });
        await expect(page.locator('#restart-button')).toBeHidden();
        if (scenario !== 'practice')
          await expect(page.locator('#ranked-ghost-choice')).toBeInViewport({
            ratio: 1,
          });
      }
    }
    if (process.env.RESULTS_BASELINE === '1') return;
    if (scenario === 'pb' || scenario === 'non-pb') {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.clock.runFor(100);
      await page.locator('#leaderboard-title').click();
      await expect(page.locator('#leaderboard-top')).toBeVisible();
      await expect(page.locator('#retry-button')).toBeInViewport({ ratio: 1 });
      await expect(
        page.locator('#leaderboard-top tbody tr td:last-child')
      ).toHaveText([
        ((replay.endTick - (scenario === 'non-pb' ? 120 : 0)) / 120).toFixed(
          3
        ) + 's',
        ((replay.endTick + (scenario === 'non-pb' ? 0 : 120)) / 120).toFixed(
          3
        ) + 's',
      ]);
      await page.screenshot({
        path: info.outputPath('standings-expanded.png'),
      });
      await page.locator('#leaderboard-title').click();
      await page.locator('#ranked-ghost-choice').selectOption('leader');
      await expect(page.locator('#ranked-ghost-status')).toHaveText(
        'Leader unavailable.'
      );
      expect(f.starts()).toBe(1);
      expect(f.ghostReads()).toBe(1);
      await expect(page.locator('#ranked-ghost-choice')).toBeInViewport({
        ratio: 1,
      });
    }
    await expect(page.locator('#race')).toHaveAttribute(
      'data-phase',
      'finished'
    );
    await page.locator('#retry-button').focus();
    await page.keyboard.press('Tab');
    if (scenario !== 'practice') {
      await expect(page.locator('#ranked-ghost-choice')).toBeFocused();
      expect(
        await page
          .locator('#ranked-ghost-choice')
          .evaluate((el) => el.matches(':focus-visible'))
      ).toBe(true);
    }
    await page.locator('#card-title').focus();
    await page.keyboard.down('Space');
    await page.clock.runFor(500);
    await page.keyboard.up('Space');
    expect(f.submits()).toBe(scenario === 'practice' ? 0 : 1);
  });
}
