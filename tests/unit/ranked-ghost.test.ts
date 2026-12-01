import {
  ghostRecordKey,
  readGhostRecord,
} from '../../src/server/core/ghost-record.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createDailyChallengeRecord,
  dailyChallengeView,
} from '../../src/shared/daily-challenge.ts';
import { generateElevatedCircuit } from '../../src/shared/elevated-generator.ts';
import {
  traceVerifiedReplay,
  readLeaderGhost,
} from '../../src/server/core/ranked-ghost.ts';
import {
  parseRankedGhost,
  matchRankedGhost,
} from '../../src/shared/ranked-ghost.ts';
import { runReplay } from '../../src/shared/replay.ts';
import {
  createCompetitionService,
  personalBestKey,
  parsePersonalBest,
} from '../../src/server/core/competition.ts';
import { createRankedRaceService } from '../../src/server/core/ranked-races.ts';
import { createSimulationDriver } from '../../src/client/simulation-driver.ts';
import type { Replay } from '../../src/shared/replay.ts';
import { CompetitionTestStore } from './fixtures/competition-store.ts';
const noon = Date.parse('2026-11-30T12:00:00Z');
const generated = generateElevatedCircuit('showcase-3');
const replay = generated.quality.fastReplay!;
const pending = createDailyChallengeRecord({
  subredditId: 't5_home',
  day: '2026-11-30',
  createdAtMs: noon,
  requestedSeed: 'showcase-3',
  generated,
});
async function fixture() {
  const course = await pending,
    store = new CompetitionTestStore(() => noon);
  let id = 0;
  async function finish(userId: string, ghost = true, tape: Replay = replay) {
    const competition = createCompetitionService({
      context: { userId, subredditId: 't5_home', postId: 't3_race' },
      daily: { getForPost: async () => dailyChallengeView(course, noon) },
      store,
      now: () => noon,
      getUsername: async () => userId.slice(3),
    });
    const ranked = createRankedRaceService({
      context: { userId, subredditId: 't5_home', postId: 't3_race' },
      daily: {
        getForPost: async () => dailyChallengeView(course, noon),
        read: async () => course,
      },
      store,
      now: () => noon,
      newSessionId: () =>
        `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`,
      consumeStartBudget: async () => {},
      consumeVerifyBudget: async () => {},
      commitVerified: (candidate, trace) =>
        competition.commitVerified(candidate, ghost ? trace : undefined),
    });
    const session = await ranked.start();
    return ranked.submit({ sessionId: session.sessionId, replay: tape });
  }
  return { course, store, finish };
}
test('bounded server trace uses exact authoritative replay and public fields only', async () => {
  const { course } = await fixture();
  const trace = traceVerifiedReplay(course, replay);
  assert.equal(trace.ticks, runReplay(course.track, replay).finishTicks);
  assert.ok(trace.points.length <= 256);
  assert.ok(JSON.stringify(trace).length < 12000);
  assert.equal(trace.points[0]?.[0], 0);
  assert.equal(trace.points.at(-1)?.[0], trace.ticks);
  assert.doesNotMatch(
    JSON.stringify(trace),
    /t2_|sessionId|receipt|token|transitions/
  );
  for (const patch of [
    {
      points: [
        [0, 0, 0, 0],
        [1, NaN, 0, 0],
      ],
    },
    { ticks: 1 },
    { trackHash: '0'.repeat(64) },
    { day: '2026-12-01' },
    { simulationVersion: 'unsupported' },
    { handlingVersion: 'old' },
    { userId: 't2_leak' },
  ])
    assert.throws(() => matchRankedGhost({ ...trace, ...patch }, course));
  assert.throws(() =>
    traceVerifiedReplay(course, { ...replay, endTick: replay.endTick - 1 })
  );
});
test('legacy #1 has no ghost; tied eligible #2 is never substituted; first tie keeps its own atomic trace', async () => {
  const f = await fixture();
  await f.finish('t2_aaa', false);
  await f.finish('t2_bbb');
  assert.equal(await readLeaderGhost(f.course, f.store), null);
  const raw = await f.store.get(
    personalBestKey('t5_home', f.course.day, 't2_bbb')
  );
  assert.ok(raw);
  const best = parsePersonalBest(raw);
  const trace = readGhostRecord(
    await f.store.get(
      ghostRecordKey(personalBestKey('t5_home', f.course.day, 't2_bbb'))
    ),
    best.receipt
  );
  assert.equal(trace?.ticks, best.receipt.response.finishTicks);
});
test('simultaneous tied finishes select deterministic first place, retain consistent PB and snapshot', async () => {
  const f = await fixture();
  await Promise.all([f.finish('t2_bbb'), f.finish('t2_aaa')]);
  const snapshot = await readLeaderGhost(f.course, f.store);
  assert.ok(snapshot);
  const key = personalBestKey('t5_home', f.course.day, 't2_aaa');
  const raw = await f.store.get(key);
  assert.ok(raw);
  const best = parsePersonalBest(raw);
  assert.deepEqual(
    snapshot,
    readGhostRecord(await f.store.get(ghostRecordKey(key)), best.receipt)
  );
  const ghostKey = ghostRecordKey(key);
  const rawGhost = await f.store.get(ghostKey);
  assert.ok(rawGhost);
  const tampered = JSON.parse(rawGhost);
  tampered.ghost.trackHash = '0'.repeat(64);
  f.store.rawSet(ghostKey, JSON.stringify(tampered));
  assert.equal(await readLeaderGhost(f.course, f.store), null);
  assert.equal(snapshot.trackHash, f.course.trackHash);
  assert.throws(() =>
    parseRankedGhost({
      ...snapshot,
      points: Array(257).fill(snapshot.points[0]),
    })
  );
});

test('a faster replacement changes the leader, its own trace stays bound, and score output ignores optional visuals', async () => {
  const f = await fixture();
  const driver = createSimulationDriver(f.course.track);
  driver.start(0);
  driver.setInput(true, 0);
  let elapsed = 0;
  while (driver.active && elapsed < 130000) {
    elapsed += 1000 / 120;
    driver.advance(elapsed);
  }
  assert.equal(driver.raceState.phase, 'finished');
  const slow = driver.replay;
  assert.ok(slow.endTick >= replay.endTick);
  const first = await f.finish('t2_slow', true, slow);
  const old = await readLeaderGhost(f.course, f.store);
  assert.ok(old);
  assert.equal(old.ticks, first.finishTicks);
  const faster = await f.finish('t2_fast', true, replay);
  const current = await readLeaderGhost(f.course, f.store);
  assert.ok(current);
  assert.equal(current.ticks, faster.finishTicks);
  assert.equal(old.ticks, first.finishTicks);
  assert.equal(current.trackHash, f.course.trackHash);
  const g = await fixture();
  const same = await g.finish('t2_fast', false, replay);
  assert.equal(same.finishTicks, faster.finishTicks);
  assert.equal(same.finishTimeMs, faster.finishTimeMs);
});

for (const fault of [
  'proofs-only',
  'receipt-only',
  'score-only',
  'no-revision',
] as const) {
  test(`optional trace remains atomic with reconciled score after ${fault}`, async () => {
    const f = await fixture();
    f.store.partialNext = fault;
    await f.finish('t2_racer');
    const trace = await readLeaderGhost(f.course, f.store);
    assert.ok(trace);
    const raw = await f.store.get(
      personalBestKey('t5_home', f.course.day, 't2_racer')
    );
    assert.ok(raw);
    const best = parsePersonalBest(raw);
    assert.equal(trace.ticks, best.receipt.response.finishTicks);
    assert.deepEqual(
      trace,
      readGhostRecord(
        await f.store.get(
          ghostRecordKey(personalBestKey('t5_home', f.course.day, 't2_racer'))
        ),
        best.receipt
      )
    );
  });
}

test('public ghost HTTP route rejects selectors and never serializes private fields from a damaged adapter', async () => {
  const { createApiApp } = await import('../../src/server/app.ts');
  const course = await pending;
  const trace = traceVerifiedReplay(course, replay);
  const unused = async (): Promise<never> => {
    throw Error('unused fixture');
  };
  let calls = 0;
  const app = createApiApp(() => ({
    leaderGhost: async () => {
      calls++;
      return {
        ...trace,
        privateUserId: 't2_private_fixture',
        token: 'secret_fixture',
      };
    },
    getDailyChallenge: unused,
    startRankedRace: unused,
    submitRun: unused,
    getLeaderboard: unused,
    todayRacePost: unused,
  }));
  const bad = await app.request(
    '/api/trpc/leaderGhost?input=' +
      encodeURIComponent(
        JSON.stringify({ day: '2026-01-01', postId: 't3_other' })
      )
  );
  assert.equal(bad.status, 400);
  assert.equal(calls, 0);
  const response = await app.request('/api/trpc/leaderGhost');
  assert.notEqual(response.status, 200);
  const text = await response.text();
  assert.doesNotMatch(text, /t2_private_fixture|secret_fixture/);
});

test('a real accepted fixture lap yields only bounded public geometry through the player HTTP endpoint', async () => {
  const { createApiApp } = await import('../../src/server/app.ts');
  const f = await fixture();
  const unused = async (): Promise<never> => {
    throw Error('unused fixture');
  };
  const app = createApiApp(() => ({
    leaderGhost: () => readLeaderGhost(f.course, f.store),
    getDailyChallenge: unused,
    startRankedRace: unused,
    submitRun: unused,
    getLeaderboard: unused,
    todayRacePost: unused,
  }));
  let result = await app.request('/api/trpc/leaderGhost');
  assert.equal(result.status, 200);
  assert.match(await result.text(), /"data":null/);
  await f.finish('t2_api');
  result = await app.request('/api/trpc/leaderGhost');
  assert.equal(result.status, 200);
  const text = await result.text();
  assert.doesNotMatch(
    text,
    /t2_api|sessionId|replayFingerprint|receipt|token|transitions/
  );
  const body = JSON.parse(text);
  const trace = matchRankedGhost(body.result.data, f.course);
  assert.equal(trace.ticks, replay.endTick);
  assert.ok(trace.points.length <= 256);
});
