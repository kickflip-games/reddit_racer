/** Real game camera captures, using saved daily views and ordinary one-button input. */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, devices, expect, type Page } from '@playwright/test';
import { generateCurrentDailyCircuit } from '../src/shared/braking-course-generator';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
  DAY_MILLISECONDS,
} from '../src/shared/daily-challenge';
import { HYBRID_COURSE_VERSION } from '../src/shared/experimental-course-version';
import {
  RESULTS_RETENTION_MS,
  type LeaderboardView,
} from '../src/shared/leaderboard';
import {
  COUNTDOWN_TICKS,
  createRacingState,
  prepareRace,
  raceInputTick,
  startRace,
  stepRace,
} from '../src/shared/race-rules';
import type { Replay } from '../src/shared/replay';
import { SIMULATION_HZ } from '../src/shared/simulation';
import { sampleTrack, type Track } from '../src/shared/track';
import { findTrackCrossings } from '../src/shared/track-crossings';

const destination = process.argv[2];
const mode = process.argv[3] ?? 'both';
if (
  !destination ||
  !['both', 'baseline', 'experimental', 'hybrid', 'sheets'].includes(mode)
)
  throw new Error(
    'Usage: tsx scripts/capture-experimental-courses.ts OUTPUT [baseline|experimental|both|hybrid|sheets]'
  );
const firstDay = process.env.CAPTURE_FIRST_DAY ?? '2026-12-02';
const dayCount = Number(process.env.CAPTURE_DAYS ?? 30);
const onlyDays = process.env.CAPTURE_ONLY_DAYS?.split(',');
assert(Number.isSafeInteger(dayCount) && dayCount >= 1 && dayCount <= 30);
const dateRange = Array.from({ length: dayCount }, (_, index) =>
  new Date(Date.parse(firstDay) + index * DAY_MILLISECONDS)
    .toISOString()
    .slice(0, 10)
);
const days = mode === 'hybrid' ? (onlyDays ?? dateRange) : dateRange;
const base = process.env.CAPTURE_URL ?? 'http://127.0.0.1:5173';
const playtestDays = new Set(
  (process.env.CAPTURE_PLAYTEST_DAYS ?? '').split(',')
);
const frameMs = Number(process.env.CAPTURE_FRAME_MS ?? 50);
assert(Number.isInteger(frameMs) && frameMs >= 16 && frameMs <= 100);
const useTouch = process.env.CAPTURE_INPUT === 'touch';
const captureCurve = process.env.CAPTURE_CURVE_VIEW === '1';
const hybridVersion =
  process.env.CAPTURE_HYBRID_V1 === '1' ? HYBRID_COURSE_VERSION : undefined;
const viewport = { width: 393, height: 568 };
const tickMilliseconds = 1000 / SIMULATION_HZ;

/** Rank the upcoming bends inside the chase camera's lookahead. */
function visibleTurn(track: Track, distance: number): number {
  let left = 0;
  let right = 0;
  let previous = sampleTrack(track, distance - 2);
  for (let offset = 2; offset <= 30; offset += 4) {
    const next = sampleTrack(track, distance + offset);
    const turn = Math.atan2(
      previous.tx * next.tz - previous.tz * next.tx,
      previous.tx * next.tx + previous.tz * next.tz
    );
    left += Math.max(0, turn);
    right += Math.max(0, -turn);
    previous = next;
  }
  return left + right + Math.min(left, right) * 3;
}

function captureTicks(track: Track, replay: Replay, captureGap: boolean) {
  const crossings = findTrackCrossings(track);
  const gap = captureGap ? track.jumps?.[0] : undefined;
  let race =
    replay.schemaVersion === 2
      ? startRace(prepareRace(track))
      : createRacingState(track);
  let held = false;
  let transitionIndex = 0;
  let highlight = { tick: 0, score: -Infinity };
  let curve = { tick: 0, score: 0 };
  let flight = { tick: 0, clearance: 0 };
  let crossing = { tick: 0, distance: Infinity };
  let gapApproach = { tick: 0, error: Infinity };
  let gapFlight = { tick: 0, error: Infinity, landings: 0 };
  let gapLandingTick = 0;
  while (race.phase === 'countdown' || race.phase === 'racing') {
    const next = replay.transitions[transitionIndex];
    if (next?.tick === raceInputTick(race)) {
      held = next.held;
      transitionIndex++;
    }
    race = stepRace(track, race, held);
    const { tick, distance, speed, vertical, recovering, offRoad } =
      race.simulation;
    if (speed < 5 || recovering || offRoad) continue;
    const frame = sampleTrack(track, distance);
    const rise = (vertical?.height ?? 0) - (frame.y ?? 0);
    if (
      captureCurve &&
      !vertical?.airborne &&
      distance >= 30 &&
      distance <= track.totalLength - 30
    ) {
      const score = visibleTurn(track, distance);
      if (score > curve.score) curve = { tick, score };
    }
    if (gap && vertical) {
      const approach = Math.abs(distance - (gap.takeoff - 4));
      const gapCenterError = Math.abs(
        distance - (gap.takeoff + gap.landing) / 2
      );
      if (distance < gap.takeoff && approach < gapApproach.error)
        gapApproach = { tick, error: approach };
      if (
        distance >= gap.takeoff &&
        distance < gap.landing &&
        vertical.airborne &&
        gapCenterError < gapFlight.error
      )
        gapFlight = {
          tick,
          error: gapCenterError,
          landings: vertical.landings,
        };
      if (
        gapFlight.tick &&
        distance >= gap.landing &&
        !vertical.airborne &&
        vertical.landings > gapFlight.landings &&
        !gapLandingTick
      )
        // Allow one presentation frame to show the wheels settled after touchdown.
        gapLandingTick = tick + Math.ceil(frameMs / tickMilliseconds) + 2;
    }
    if (rise > flight.clearance && vertical?.airborne)
      flight = { tick, clearance: rise };
    for (const deck of crossings) {
      const offset = Math.abs(distance - deck.lowerS);
      if (offset < crossing.distance) crossing = { tick, distance: offset };
    }
    if (tick < 320 || tick > replay.endTick * 0.43) continue;
    // Compare both generators at a representative corner/crest, in the same camera.
    const score =
      Math.min(1.6, rise * 1.9) +
      Math.abs(frame.curvature) * 16 +
      Math.abs(frame.grade ?? 0) +
      (held ? 0 : 0.35) +
      (frame.y ?? 0) / 34;
    if (score > highlight.score) highlight = { tick, score };
  }
  assert(highlight.tick > 0, 'Expected an early gameplay capture pose');
  if (gap)
    assert(
      gapApproach.tick && gapFlight.tick && gapLandingTick,
      'Expected a complete short-gap flight'
    );
  return {
    highlight: highlight.tick,
    curve: curve.tick,
    flight: flight.tick,
    crossing: crossing.tick,
    gap: gap && {
      geometry: gap,
      approach: gapApproach.tick,
      flight: gapFlight.tick,
      landing: gapLandingTick,
      previousLandings: gapFlight.landings,
    },
  };
}

async function screenshotState(page: Page) {
  return page.locator('#race').evaluate((race) => ({
    phase: race.dataset.phase,
    hash: race.dataset.trackHash,
    sceneryVersion: race.dataset.sceneryVersion,
    plants: Number(race.dataset.vegetationCount),
    distance: Number(race.dataset.routeDistance),
    airborne: race.dataset.airborne === 'true',
    landings: Number(race.dataset.landings),
    deck: race.dataset.crossingDeck,
    roadHeight: Number(race.dataset.roadHeight),
    carHeight: Number(race.dataset.carHeight),
    speedKmh: Number(document.querySelector('#speed')?.textContent),
    drawCalls: Number(race.dataset.drawCalls),
    triangles: Number(race.dataset.triangles),
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
  }));
}

await mkdir(destination, { recursive: true });
const browser = await chromium.launch();
try {
  for (const variant of ['baseline', 'experimental', 'hybrid']) {
    if (mode !== variant && (mode !== 'both' || variant === 'hybrid')) continue;
    const hybrid =
      variant === 'hybrid'
        ? await import('../src/shared/hybrid-course-generator')
        : null;
    const generate =
      variant === 'baseline'
        ? generateCurrentDailyCircuit
        : hybrid
          ? (seed: string) => hybrid.generateHybridCircuit(seed, hybridVersion)
          : (await import('../src/shared/experimental-daily-course'))
              .generateExperimentalDailyCircuit;
    const manifest = join(destination, `gameplay-${variant}.json`);
    const rows = new Map<string, unknown>();
    if (onlyDays && existsSync(manifest)) {
      const previous: unknown = JSON.parse(await readFile(manifest, 'utf8'));
      assert(Array.isArray(previous));
      for (const row of previous) {
        assert(
          typeof row === 'object' &&
            row &&
            'day' in row &&
            typeof row.day === 'string'
        );
        rows.set(row.day, row);
      }
    }
    for (const day of days) {
      if (onlyDays && !onlyDays.includes(day)) continue;
      const seed = `daily:t5_kyc33w:${day}`;
      const generated = generate(seed);
      const replay = generated.quality.fastReplay;
      if (!replay)
        throw new Error(`Missing accepted replay for ${variant} ${day}`);
      const ticks = captureTicks(generated.track, replay, variant === 'hybrid');
      const now = Date.parse(`${day}T12:00:00Z`);
      const view = dailyChallengeView(
        await createDailyChallengeRecord({
          day,
          subredditId: 't5_kyc33w',
          createdAtMs: now,
          requestedSeed: seed,
          generated,
        }),
        now
      );
      const record = view.challenge;
      const completeLap =
        variant === 'hybrid' ||
        (variant === 'experimental' && playtestDays.has(day));
      const page = await browser.newPage({
        ...devices['Pixel 7'],
        viewport,
        deviceScaleFactor: 1,
      });
      try {
        const touch = useTouch
          ? await page.context().newCDPSession(page)
          : null;
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (event) => {
          if (
            event.type() === 'error' &&
            !event.text().includes('status of 401')
          )
            errors.push(`${event.text()} ${event.location().url}`);
        });
        await page.route('**/api/trpc/dailyChallenge*', (route) =>
          route.fulfill({
            json: { result: { data: view } },
          })
        );
        await page.route('**/api/trpc/dailyStandings*', (route) =>
          route.fulfill({ json: { result: { data: null } } })
        );
        const leaderboard: LeaderboardView = {
          challengeId: record.id,
          challengeHash: record.challengeHash,
          day,
          simulationHz: SIMULATION_HZ,
          serverNowMs: now,
          retainedUntilMs: record.endsAtMs + RESULTS_RETENTION_MS,
          status: 'available',
          viewer: 'signed-out',
          top: [],
          me: null,
          nearby: [],
          outcome: null,
        };
        await page.route('**/api/trpc/getLeaderboard*', (route) =>
          route.fulfill({ json: { result: { data: leaderboard } } })
        );
        await page.route('**/api/trpc/startRankedRace*', (route) =>
          route.fulfill({
            status: 401,
            json: {
              error: {
                message: 'Signed out in local comparison',
                code: -32001,
                data: { code: 'UNAUTHORIZED', httpStatus: 401 },
              },
            },
          })
        );
        await page.clock.install({ time: new Date(now) });
        // Control presentation cadence so WebGL throughput does not affect input
        // timing. Each frame still advances the real fixed-step game clock.
        await page.addInitScript((frameMilliseconds) => {
          window.requestAnimationFrame = (callback) =>
            window.setTimeout(
              () => callback(performance.now()),
              frameMilliseconds
            );
          window.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
        }, frameMs);
        await page.goto(`${base}/game.html?daily=1`);
        const scene = page.locator('#race');
        await expect(scene).toHaveAttribute('data-car-load', 'ready', {
          timeout: 30_000,
        });
        await expect(scene).toHaveAttribute('data-scenery-art', 'kenney');
        if (variant === 'hybrid')
          await expect(scene).toHaveAttribute(
            'data-scenery-version',
            'wooded-clearings-v1'
          );
        await expect(scene).toHaveAttribute(
          'data-track-hash',
          record.trackHash
        );
        await page.clock.pauseAt(new Date(now + 60_000));
        await page.locator('#start-button').click();
        await expect(scene).toHaveAttribute('data-phase', 'countdown');
        const clockStart = await page.evaluate(() => performance.now());
        const epoch = clockStart + COUNTDOWN_TICKS * tickMilliseconds;
        const advanceTo = async (tick: number) => {
          const clockNow = await page.evaluate(() => performance.now());
          await page.clock.runFor(
            Math.max(
              0,
              Math.floor(epoch + tick * tickMilliseconds - clockNow + 3)
            )
          );
        };

        const screenshots = [
          { tick: ticks.highlight, filename: `${variant}-${day}.png` },
        ];
        if (completeLap) {
          if (ticks.curve)
            screenshots.push({
              tick: ticks.curve,
              filename: `${variant}-${day}-curve.png`,
            });
          if (ticks.flight)
            screenshots.push({
              tick: ticks.flight,
              filename: `${variant}-${day}-flight.png`,
            });
          if (ticks.crossing)
            screenshots.push({
              tick: ticks.crossing,
              filename: `${variant}-${day}-underpass.png`,
            });
          if (ticks.gap)
            screenshots.push(
              {
                tick: ticks.gap.approach,
                filename: `${variant}-${day}-gap-approach.png`,
              },
              {
                tick: ticks.gap.flight,
                filename: `${variant}-${day}-gap-air.png`,
              },
              {
                tick: ticks.gap.landing,
                filename: `${variant}-${day}-gap-land.png`,
              }
            );
        }
        const lastTick = completeLap ? replay.endTick + 24 : ticks.highlight;
        const events = [
          ...new Set([
            ...screenshots.map(({ tick }) => tick),
            ...replay.transitions
              .map(({ tick }) => tick)
              .filter((tick) => tick <= lastTick),
            lastTick,
          ]),
        ].sort((left, right) => left - right);
        const captures = [];
        for (const tick of events) {
          await advanceTo(tick);
          const transition = replay.transitions.find(
            (input) => input.tick === tick
          );
          if (transition && touch) {
            await touch.send('Input.dispatchTouchEvent', {
              type: transition.held ? 'touchStart' : 'touchEnd',
              touchPoints: transition.held
                ? [{ x: viewport.width / 2, y: viewport.height * 0.63 }]
                : [],
            });
          } else if (transition?.held) await page.keyboard.down('Space');
          else if (transition) await page.keyboard.up('Space');
          for (const { filename } of screenshots.filter(
            (capture) => capture.tick === tick
          )) {
            const state = await screenshotState(page);
            assert.equal(state.phase, 'racing');
            assert.equal(state.horizontalOverflow, false);
            assert(
              state.distance > 0 && state.speedKmh > 0,
              'Expected a moving car'
            );
            if (filename.endsWith('-flight.png'))
              assert.equal(state.airborne, true);
            if (filename.endsWith('-underpass.png'))
              assert.equal(state.deck, 'lower');
            if (ticks.gap && filename.endsWith('-gap-approach.png')) {
              assert(
                state.distance >= ticks.gap.geometry.takeoff - 10 &&
                  state.distance < ticks.gap.geometry.takeoff,
                'Expected the car on the final takeoff approach'
              );
            }
            if (ticks.gap && filename.endsWith('-gap-air.png')) {
              assert.equal(state.airborne, true);
              assert(
                state.distance >= ticks.gap.geometry.takeoff &&
                  state.distance < ticks.gap.geometry.landing,
                'Expected the car in the canonical gap'
              );
            }
            if (ticks.gap && filename.endsWith('-gap-land.png')) {
              assert.equal(state.airborne, false);
              assert(
                state.distance >= ticks.gap.geometry.landing &&
                  state.landings > ticks.gap.previousLandings,
                'Expected a completed touchdown beyond the gap'
              );
            }
            await page.screenshot({ path: join(destination, filename) });
            captures.push({ tick, filename, ...state });
          }
        }
        const finish = await screenshotState(page);
        let lapTime = null;
        if (completeLap) {
          await expect(scene).toHaveAttribute('data-phase', 'finished');
          lapTime = await page.locator('#card-title').textContent();
          assert.equal(
            lapTime,
            `${(replay.endTick / SIMULATION_HZ).toFixed(3).padStart(6, '0')} seconds`
          );
        }
        assert.deepEqual(errors, []);
        rows.set(day, {
          day,
          seed,
          version: generated.track.generatorVersion,
          sourceReplaySeconds: replay.endTick / SIMULATION_HZ,
          viewport,
          input: touch ? 'touch' : 'space',
          presentationFrameMs: frameMs,
          ...(variant === 'hybrid'
            ? {
                jumps: generated.track.jumps ?? [],
                crossings: findTrackCrossings(generated.track).length,
              }
            : {}),
          captures,
          finish,
          lapTime,
        });
        console.log(
          variant,
          day,
          captures
            .map(({ speedKmh, deck }) => `${speedKmh} km/h ${deck}`)
            .join(', '),
          lapTime ?? ''
        );
      } finally {
        await page.close();
      }
    }
    await writeFile(
      manifest,
      JSON.stringify(
        (variant === 'hybrid' ? [...rows.keys()].sort() : days).flatMap(
          (day) => (rows.has(day) ? [rows.get(day)] : [])
        ),
        null,
        2
      ) + '\n'
    );
  }

  if (mode === 'both' || mode === 'sheets') {
    const image = async (variant: string, day: string) =>
      (await readFile(join(destination, `${variant}-${day}.png`))).toString(
        'base64'
      );
    const page = await browser.newPage({
      viewport: { width: 1040, height: 1300 },
      deviceScaleFactor: 1,
    });
    for (let start = 0; start < days.length; start += 10) {
      const batch = days.slice(start, start + 10);
      const figures = await Promise.all(
        batch.map(
          async (day) =>
            `<section><h2>${day} UTC</h2><div class="pair">${(
              await Promise.all(
                ['baseline', 'experimental'].map(
                  async (variant) =>
                    `<figure><figcaption>${variant}</figcaption><img alt="" src="data:image/png;base64,${await image(variant, day)}"></figure>`
                )
              )
            ).join('')}</div></section>`
        )
      );
      await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Daily Lap gameplay comparison</title>
        <style>body{margin:0;background:#202925;color:#edf2db;font:16px system-ui;padding:24px}h1{margin:0 0 14px}
        main,.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
        h2{margin:2px 0 4px;font-size:15px;font-weight:650}figure{margin:0}figcaption{margin:0 0 3px;color:#c9d9af;text-transform:capitalize}
        img{display:block;width:100%;border-radius:5px}</style>
        <h1>Daily Lap · 393 × 568 gameplay</h1><main>${figures.join('')}</main></html>`);
      await page.screenshot({
        path: join(
          destination,
          `gameplay-${String(start / 10 + 1).padStart(2, '0')}.jpg`
        ),
        fullPage: true,
        quality: 86,
      });
    }
    await page.close();
  }
} finally {
  await browser.close();
}
