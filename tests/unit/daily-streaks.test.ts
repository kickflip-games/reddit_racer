import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createDailyStreakService,
  type StreakStore,
} from '../../src/server/core/daily-streaks';
import {
  dailyChallengeId,
  utcDayWindow,
  RANKED_ROLLOVER_GRACE,
  RANKED_SESSION_MAX_AGE,
} from '../../src/shared/daily-challenge';
import type { VerificationReceiptRecord } from '../../src/server/core/ranked-races';

const DAY = 86_400_000;
const actor = { subredditId: 't5_home', userId: 't2_racer' };
function receipt(day: string): VerificationReceiptRecord {
  const { endsAtMs } = utcDayWindow(day);
  const createdAtMs = endsAtMs - 60_000;
  const sessionId = '00000000-0000-4000-8000-000000000001';
  const challengeId = dailyChallengeId(actor.subredditId, day);
  return {
    schemaVersion: 1,
    replayFingerprint: 'a'.repeat(64),
    session: {
      schemaVersion: 1,
      ...actor,
      postId: 't3_race',
      day,
      sessionId,
      challengeId,
      challengeHash: 'b'.repeat(64),
      trackHash: 'c'.repeat(64),
      simulationVersion: 'sim-v1',
      handlingVersion: 'handling-v1',
      simulationHz: 120,
      createdAtMs,
      expiresAtMs: Math.min(
        createdAtMs + RANKED_SESSION_MAX_AGE,
        endsAtMs + RANKED_ROLLOVER_GRACE
      ),
    },
    response: {
      sessionId,
      challengeId,
      challengeHash: 'b'.repeat(64),
      finishTicks: 120,
      simulationHz: 120,
      finishTimeMs: 1000,
      verifiedAtMs: createdAtMs + 1000,
    },
  };
}
function setup(userId: string | undefined = actor.userId) {
  const data = new Map<string, string>();
  let now = Date.parse('2026-12-07T23:59:30Z');
  let loseReply = false;
  let conflicts = 0;
  const store: StreakStore = {
    get: async (key) => data.get(key),
    compareAndSwap: async (key, expected, writes) => {
      if (conflicts-- > 0 || data.get(key) !== expected) return false;
      for (const [name, value] of writes) data.set(name, value);
      if (loseReply) {
        loseReply = false;
        return false;
      }
      return true;
    },
  };
  const service = createDailyStreakService({
    store,
    subredditId: actor.subredditId,
    ...(userId ? { userId } : {}),
    now: () => now,
  });
  return {
    service,
    data,
    store,
    setNow: (value: number) => {
      now = value;
    },
    loseReply: () => {
      loseReply = true;
    },
    conflict: (value: number) => {
      conflicts = value;
    },
  };
}

test('one completion per daily date across duplicate submissions, new sessions and concurrent devices', async () => {
  const h = setup();
  const second = createDailyStreakService({
    store: h.store,
    ...actor,
    now: () => Date.parse('2026-12-07T23:59:30Z'),
  });
  await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      (i % 2 ? second : h.service).award(receipt('2026-12-07'))
    )
  );
  assert.equal((await h.service.read())?.current, 1);
  assert.equal((await h.service.read())?.longest, 1);
  assert.equal(h.data.size, 2);
});
test('consecutive days extend, missed days reset current but preserve longest', async () => {
  const h = setup();
  for (const day of ['2026-12-05', '2026-12-06', '2026-12-07'])
    await h.service.award(receipt(day));
  assert.equal((await h.service.read())?.current, 3);
  h.setNow(Date.parse('2026-12-09T00:00:00Z'));
  assert.equal((await h.service.read())?.current, 0);
  await h.service.award(receipt('2026-12-09'));
  assert.equal((await h.service.read())?.current, 1);
  assert.equal((await h.service.read())?.longest, 3);
});
test('UTC rollover credits admitted date, including yesterday arriving after today', async () => {
  const h = setup();
  await h.service.award(receipt('2026-12-05'));
  h.setNow(Date.parse('2026-12-07T00:00:20Z'));
  await h.service.award(receipt('2026-12-07'));
  assert.equal((await h.service.read())?.current, 1);
  await h.service.award(receipt('2026-12-06'));
  assert.equal((await h.service.read())?.current, 3);
  assert.equal((await h.service.read())?.lastCompletionDay, '2026-12-07');
  h.setNow(Date.parse('2026-12-08T00:00:00Z'));
  assert.equal((await h.service.read())?.current, 3);
  h.setNow(Date.parse('2026-12-09T00:00:00Z'));
  assert.equal((await h.service.read())?.current, 0);
});
test('concurrent neighboring dates merge without losing either completion', async () => {
  const h = setup();
  await Promise.all(
    ['2026-12-07', '2026-12-05', '2026-12-06'].map((day) =>
      h.service.award(receipt(day))
    )
  );
  assert.equal((await h.service.read())?.current, 3);
  assert.equal((await h.service.read())?.longest, 3);
});
test('lost transaction replies and WATCH conflicts reconcile through the date marker', async () => {
  const h = setup();
  h.loseReply();
  assert.equal((await h.service.award(receipt('2026-12-07'))).current, 1);
  h.conflict(2);
  h.setNow(Date.parse('2026-12-08T12:00:00Z'));
  assert.equal((await h.service.award(receipt('2026-12-08'))).current, 2);
});
test('anonymous and wrong-account receipts cannot write, malformed or unverified data fails closed', async () => {
  const h = setup();
  const anonymous = createDailyStreakService({
    store: h.store,
    subredditId: actor.subredditId,
    now: Date.now,
  });
  assert.equal(await anonymous.read(), null);
  await assert.rejects(anonymous.award(receipt('2026-12-07')));
  const wrong = receipt('2026-12-07');
  wrong.session.userId = 't2_someoneelse';
  await assert.rejects(h.service.award(wrong));
  const invalid = receipt('2026-12-07');
  invalid.response.verifiedAtMs = invalid.session.expiresAtMs;
  await assert.rejects(h.service.award(invalid));
  assert.equal(h.data.size, 0);
});
test('long history and old receipt reconciliation correctly join separated runs', async () => {
  const h = setup();
  const days = [0, 1, 3, 4, 6, 5, 2];
  const base = Date.parse('2026-12-01T00:00:00Z');
  for (const offset of days)
    await h.service.award(
      receipt(new Date(base + offset * DAY).toISOString().slice(0, 10))
    );
  assert.equal((await h.service.read())?.current, 7);
});
