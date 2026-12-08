import { test, expect, type Page } from '@playwright/test';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
} from '../../src/shared/daily-challenge';
import { generateElevatedCircuit } from '../../src/shared/elevated-generator';
import { parseRankedSubmission } from '../../src/shared/ranked-race';
import { runReplay } from '../../src/shared/replay';
import { RESULTS_RETENTION_MS } from '../../src/shared/leaderboard';

const noon = Date.parse('2026-12-07T12:00:00Z');
const generated = generateElevatedCircuit('showcase-3');
const replay = generated.quality.fastReplay;
if (!replay) throw new Error('Missing replay-verified browser fixture');
const control = replay;
const fixture = createDailyChallengeRecord({
  subredditId: 't5_streak',
  day: '2026-12-07',
  createdAtMs: noon,
  requestedSeed: 'showcase-3',
  generated,
});
async function launch(
  page: Page,
  options: {
    anonymous?: boolean;
    analyticsFailure?: boolean;
    archived?: boolean;
  } = {}
) {
  const course = await fixture;
  let finished = false,
    starts = 0;
  let savedTicks = 0;
  let savedSession = '';
  const telemetry: { event: string; body: Record<string, unknown> }[] = [];
  await page.route('**/api/trpc/**', (route) =>
    route.fulfill({ status: 503, json: { error: 'fixture fallback' } })
  );
  await page.route('**/api/trpc/dailyChallenge*', (route) =>
    route.fulfill({
      json: {
        result: {
          data: dailyChallengeView(
            course,
            options.archived ? course.endsAtMs + 600000 : noon
          ),
        },
      },
    })
  );
  await page.route('**/api/trpc/dailyStreak*', (route) =>
    route.fulfill({
      json: {
        result: {
          data: options.anonymous
            ? null
            : {
                current: finished ? 4 : 3,
                longest: 7,
                lastCompletionDay: finished ? course.day : '2026-12-06',
                serverNowMs: noon,
              },
        },
      },
    })
  );
  await page.route('**/api/trpc/startRankedRace*', (route) => {
    if (options.anonymous)
      return route.fulfill({
        json: {
          error: {
            code: -32001,
            message: 'Sign in',
            data: { code: 'UNAUTHORIZED', httpStatus: 401 },
          },
        },
      });
    return route.fulfill({
      json: {
        result: {
          data: {
            sessionId: `00000000-0000-4000-8000-${String(++starts).padStart(12, '0')}`,
            challengeId: course.id,
            challengeHash: course.challengeHash,
            trackHash: course.trackHash,
            simulationVersion: course.simulationVersion,
            handlingVersion: course.handlingVersion,
            serverNowMs: noon,
            expiresAtMs: noon + 300000,
          },
        },
      },
    });
  });
  await page.route('**/api/trpc/submitRun*', (route) => {
    const input = parseRankedSubmission(route.request().postDataJSON());
    const result = runReplay(course.track, input.replay);
    finished = true;
    savedTicks = result.finishTicks;
    savedSession = input.sessionId;
    return route.fulfill({
      json: {
        result: {
          data: {
            sessionId: input.sessionId,
            challengeId: course.id,
            challengeHash: course.challengeHash,
            finishTicks: result.finishTicks,
            simulationHz: 120,
            finishTimeMs: (result.finishTicks / 120) * 1000,
            verifiedAtMs: noon + 60000,
          },
        },
      },
    });
  });
  await page.route('**/api/trpc/getLeaderboard*', (route) =>
    route.fulfill({
      json: {
        result: {
          data: {
            challengeId: course.id,
            challengeHash: course.challengeHash,
            day: course.day,
            simulationHz: 120,
            serverNowMs: noon,
            retainedUntilMs: course.endsAtMs + RESULTS_RETENTION_MS,
            status: 'available',
            viewer: options.anonymous ? 'signed-out' : 'signed-in',
            top: finished
              ? [
                  {
                    username: 'FixtureRacer',
                    finishTicks: savedTicks,
                    rank: 1,
                    isSelf: true,
                  },
                ]
              : [],
            me: finished
              ? {
                  username: 'FixtureRacer',
                  finishTicks: savedTicks,
                  rank: 1,
                  isSelf: true,
                }
              : null,
            nearby: finished
              ? [
                  {
                    username: 'FixtureRacer',
                    finishTicks: savedTicks,
                    rank: 1,
                    isSelf: true,
                  },
                ]
              : [],
            outcome: finished
              ? {
                  sessionId: savedSession,
                  previousBestTicks: null,
                  personalBestTicks: savedTicks,
                  isPersonalBest: true,
                  improvementTicks: null,
                }
              : null,
          },
        },
      },
    })
  );
  await page.route('**/api/telemetry/**', (route) => {
    const event = route.request().url().split('/').pop() ?? '';
    const body = route.request().postDataJSON();
    telemetry.push({ event, body });
    if (options.analyticsFailure)
      return route.fulfill({
        status: 503,
        json: { error: 'analytics offline' },
      });
    return route.fulfill({
      json: {
        ...(event === 'start' ? { journeyId: `journey_${starts}` } : {}),
        receipt: { status: 'JOURNEY_RECEIPT_VALID', message: 'fixture' },
      },
    });
  });
  await page.clock.install({ time: new Date(noon) });
  await page.goto('/game.html');
  await expect(page.locator('#race')).toHaveAttribute('data-car-load', 'ready');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await expect
    .poll(() => telemetry.filter((e) => e.event === 'app-ready').length)
    .toBe(1);
  return { course, telemetry, starts: () => starts };
}
async function drive(page: Page, touch: boolean) {
  await page.locator('#start-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  const epoch = (await page.evaluate(() => performance.now())) + 3000;
  const session = touch ? await page.context().newCDPSession(page) : null;
  const held = async (value: boolean) => {
    if (session) {
      await session.send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: 2,
      });
      await session.send('Input.dispatchTouchEvent', {
        type: value ? 'touchStart' : 'touchEnd',
        touchPoints: value ? [{ x: 180, y: 200, id: 1 }] : [],
      });
    } else if (value) await page.keyboard.down('Space');
    else await page.keyboard.up('Space');
  };
  await held(true);
  await page.clock.runFor(3020);
  for (const change of control.transitions.slice(1)) {
    const now = await page.evaluate(() => performance.now());
    await page.clock.runFor(
      Math.max(0, epoch + (change.tick * 1000) / 120 - now)
    );
    await held(change.held);
  }
  const now = await page.evaluate(() => performance.now());
  await page.clock.runFor(
    Math.max(0, epoch + (control.endTick * 1000) / 120 - now) + 80
  );
  await held(false);
  await expect(page.locator('#card')).toHaveAttribute(
    'data-outcome',
    'verified'
  );
}

test('built daily home and verified results show compact account streak and ordered native journey', async ({
  page,
}, info) => {
  const mobile = info.project.name === 'mobile-chromium';
  await page.setViewportSize(
    mobile ? { width: 320, height: 568 } : { width: 1280, height: 800 }
  );
  const h = await launch(page);
  await expect(page.locator('#daily-streak-value')).toHaveText('3');
  expect(h.telemetry.map((e) => e.event)).toEqual(['app-ready']);
  const assertFit = async () => {
    const card = page.locator('#card');
    expect(
      await card.evaluate((el) => el.scrollHeight - el.clientHeight)
    ).toBeLessThanOrEqual(1);
    const flame = await page.locator('#daily-streak').boundingBox();
    const panel = await card.boundingBox();
    if (!flame || !panel) throw new Error('Missing visible streak');
    expect(flame.x + flame.width).toBeLessThanOrEqual(panel.x + panel.width);
    expect(flame.y).toBeGreaterThanOrEqual(panel.y);
  };
  await assertFit();
  await page.screenshot({ path: info.outputPath('daily-home-streak.png') });
  await drive(page, mobile);
  await expect(page.locator('#daily-streak-value')).toHaveText('4');
  await expect(page.locator('#result-rank')).toHaveText('#1');
  await expect(page.locator('#daily-streak')).toHaveAttribute(
    'data-extended',
    'true'
  );
  await expect
    .poll(() => h.telemetry.filter((e) => e.event === 'end').length)
    .toBe(1);
  expect(
    h.telemetry
      .filter((e) => e.event === 'progress')
      .map((e) => e.body.progress)
  ).toEqual([0.25, 0.5, 0.75]);
  expect(h.telemetry.find((e) => e.event === 'end')?.body.complete).toBe(true);
  await page.clock.runFor(300);
  await expect(page.locator('#card')).toHaveCSS('opacity', '1');
  await assertFit();
  await expect(
    page.getByRole('heading', { name: 'The Daily Lap', exact: true })
  ).toBeHidden();
  await page.screenshot({ path: info.outputPath('daily-results-streak.png') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('#daily-streak svg')).toHaveCSS(
    'animation-name',
    'none'
  );
  await page.locator('#retry-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect
    .poll(() => h.telemetry.filter((e) => e.event === 'end').length)
    .toBe(2);
  expect(h.telemetry.filter((e) => e.event === 'end')[1]?.body.complete).toBe(
    false
  );
  expect(h.starts()).toBe(2);
});
test('analytics failure leaves verified time and streak intact', async ({
  page,
}) => {
  const h = await launch(page, { analyticsFailure: true });
  await drive(page, false);
  await expect(page.locator('#daily-streak-value')).toHaveText('4');
  expect(h.telemetry.filter((e) => e.event === 'end')).toHaveLength(0);
});
test('anonymous attempts do not start daily journeys', async ({ page }) => {
  const h = await launch(page, { anonymous: true });
  await expect(page.locator('#daily-streak')).toBeHidden();
  await page.locator('#start-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  expect(h.telemetry.filter((e) => e.event === 'start')).toHaveLength(0);
});

test('archived and practice courses never open daily journeys', async ({
  page,
}) => {
  const h = await launch(page, { archived: true });
  await expect(page.locator('#home-mode')).toHaveText('Archive practice');
  await page.locator('#start-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  expect(h.starts()).toBe(0);
  expect(h.telemetry.filter((e) => e.event === 'start')).toHaveLength(0);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.locator('#practice-button').click();
  await page.locator('#next-practice-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-play-mode',
    'practice'
  );
  await expect(page.locator('#race')).toHaveAttribute('data-car-load', 'ready');
  await expect(page.locator('#daily-streak')).toBeHidden();
  await page.locator('#start-button').click();
  await expect(page.locator('#race')).toHaveAttribute(
    'data-phase',
    'countdown'
  );
  expect(h.starts()).toBe(0);
  expect(h.telemetry.filter((e) => e.event === 'start')).toHaveLength(0);
});

for (const archived of [false, true]) {
  test(`bundled car does not fetch model assets for the ${archived ? 'archived' : 'ranked'} Reddit race`, async ({
    page,
  }) => {
    let modelRequests = 0;
    await page.route(/(?:race(?:-lite)?\.glb|colormap\.png)$/, (route) => {
      modelRequests++;
      return route.fulfill({ status: 503 });
    });
    const h = await launch(page, { archived });
    await expect(page.locator('#race')).toHaveAttribute(
      'data-car-art',
      'kenney'
    );
    await page.locator('#start-button').click();
    await expect(page.locator('#race')).toHaveAttribute(
      'data-phase',
      'countdown'
    );
    expect(h.starts()).toBe(archived ? 0 : 1);
    expect(modelRequests).toBe(0);
  });
}
