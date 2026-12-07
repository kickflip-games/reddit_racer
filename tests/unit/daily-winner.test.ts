import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createDailyWinnerService,
  winnerGateKey,
  winnerJournalKey,
  winnerCopy,
  findWinnerComment,
} from '../../src/server/core/daily-winner.ts';
import { CompetitionTestStore } from './fixtures/competition-store.ts';
import type { DailyStandingsView } from '../../src/shared/daily-standings.ts';
import { syncWinnerRolloutGate } from '../../src/server/core/winner-rollout.ts';
import { createDailyWinnerRouter } from '../../src/server/routes/daily-winner.ts';
const day = '2026-11-30',
  midnight = Date.parse('2026-12-01T00:00:00Z');
function setup() {
  let now = midnight + 300000,
    submitted = 0,
    comments: string[] = [],
    failSubmit = false,
    failReceipt = false;
  const store = new CompetitionTestStore(() => now);
  let status: DailyStandingsView['status'] = 'available';
  const view = (): DailyStandingsView => ({
    day,
    minDay: '2026-11-01',
    maxDay: '2026-12-01',
    offset: 0,
    serverNowMs: now,
    retainedUntilMs: midnight + 86400000,
    status,
    provisional: false,
    rows:
      status === 'empty'
        ? []
        : [
            { username: 'Avi', rank: 1, finishTicks: 3000, isSelf: false },
            { username: 'Speed', rank: 1, finishTicks: 3000, isSelf: false },
          ],
    nextOffset: null,
    hasMore: false,
    postUrl: null,
  });
  const original = store.compareAndSwap.bind(store);
  store.compareAndSwap = async (m) => {
    if (failReceipt && m.sets[0]?.value.includes('"phase":"sent"')) {
      failReceipt = false;
      throw Error('lost receipt');
    }
    return original(m);
  };
  const run = createDailyWinnerService({
    subredditId: 't5_home',
    store,
    now: () => now,
    newToken: () => `operation-${Math.random()}`,
    readPost: async () => ({
      id: 't3_race',
      subredditId: 't5_home',
      createdAtMs: midnight - 1000,
      available: true,
    }),
    standings: async () => view(),
    submit: async (id, body) => {
      assert.equal(id, 't3_race');
      submitted++;
      comments.push(body);
      if (failSubmit) throw Error('lost HTTP reply');
      return 't1_winner';
    },
    reconcile: async (_id, body) =>
      comments.includes(body) ? 't1_winner' : undefined,
  });
  return {
    store,
    run,
    view,
    enable: () =>
      store.rawSet(
        winnerGateKey('t5_home'),
        JSON.stringify({
          schemaVersion: 1,
          enabled: true,
          subredditId: 't5_home',
          enabledAtMs: midnight - 86400000,
        })
      ),
    setNow: (n: number) => (now = n),
    setStatus: (s: typeof status) => (status = s),
    failReceipt: () => (failReceipt = true),
    failSubmit: () => (failSubmit = true),
    count: () => submitted,
    clearComments: () => (comments = []),
  };
}
test('winner default off, after grace only, activation excludes old days', async () => {
  const s = setup();
  assert.equal((await s.run()).status, 'disabled');
  s.enable();
  s.setNow(midnight + 180000);
  assert.equal((await s.run()).status, 'early');
  s.store.rawSet(
    winnerGateKey('t5_home'),
    JSON.stringify({
      schemaVersion: 1,
      enabled: true,
      subredditId: 't5_home',
      enabledAtMs: midnight,
    })
  );
  s.setNow(midnight + 300000);
  assert.equal((await s.run()).status, 'not-enabled-for-day');
  assert.equal(s.count(), 0);
});
test('one comment for concurrent workers, ties and sequential retries', async () => {
  const s = setup();
  s.enable();
  await Promise.all(Array.from({ length: 12 }, () => s.run()));
  await s.run();
  assert.equal(s.count(), 1);
  assert.match(
    winnerCopy(s.view()),
    /joint winners: u\/Avi, u\/Speed — 25.000s/
  );
});
test('successful comment and failed receipt is reconciled without resubmission', async () => {
  const s = setup();
  s.enable();
  s.failReceipt();
  await assert.rejects(s.run());
  assert.equal(s.count(), 1);
  assert.equal((await s.run()).status, 'sent');
  assert.equal(s.count(), 1);
});
test('lost HTTP reply is reconciled; missing visibility stays uncertain without duplicates', async () => {
  const s = setup();
  s.enable();
  s.failSubmit();
  await assert.rejects(s.run());
  s.clearComments();
  assert.equal((await s.run()).status, 'uncertain');
  assert.equal(s.count(), 1);
});
test('empty final standings skip; transient failure is never recorded as empty', async () => {
  const s = setup();
  s.enable();
  s.setStatus('unavailable');
  await assert.rejects(s.run());
  assert.equal(await s.store.get(winnerJournalKey('t5_home', day)), undefined);
  s.setStatus('empty');
  assert.equal((await s.run()).status, 'empty');
  assert.equal(s.count(), 0);
  assert.equal((await s.run()).status, 'empty');
});
test('scheduler entry rejects caller dates/scope, returns retryable outage and safe result', async () => {
  let calls = 0;
  const app = createDailyWinnerRouter(async () => {
    calls++;
    if (calls === 1) throw Error('outage');
    return { status: 'sent' };
  });
  const request = (data: unknown) =>
    app.request('/announce-daily-winner', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
  assert.equal(
    (
      await request({
        name: 'announce-daily-winner',
        data: { schemaVersion: 1, day },
      })
    ).status,
    400
  );
  const task = { name: 'announce-daily-winner', data: { schemaVersion: 1 } };
  assert.equal((await request(task)).status, 500);
  assert.equal((await request(task)).status, 200);
});

test('later UTC jobs never backfill earlier posts; disabled gate and invalid mention copy fail closed', async () => {
  const s = setup();
  s.enable();
  s.setNow(midnight + 86400000 + 300000);
  await assert.rejects(s.run());
  assert.equal(s.count(), 0);
  s.setNow(midnight + 300000);
  s.store.rawSet(
    winnerGateKey('t5_home'),
    JSON.stringify({
      schemaVersion: 1,
      enabled: false,
      subredditId: 't5_home',
      enabledAtMs: midnight - 86400000,
    })
  );
  assert.equal((await s.run()).status, 'disabled');
  const bad = s.view();
  bad.rows[0]!.username = 'evil](https://example.com)';
  assert.throws(() => winnerCopy(bad));
});

test('winner task is registered with the internal handler and a 00:05 first cron opportunity', async () => {
  const { readFile } = await import('node:fs/promises');
  const config = JSON.parse(
    await readFile(new URL('../../devvit.json', import.meta.url), 'utf8')
  );
  const task = config.scheduler.tasks['announce-daily-winner'];
  assert.equal(task.endpoint, '/internal/scheduler/announce-daily-winner');
  assert.equal(task.cron, '5-59/5 * * * *');
  assert.deepEqual(task.data, { schemaVersion: 1 });
});

test('comment recovery requires the app author, exact post, top-level parent and frozen body', () => {
  const good = {
    id: 't1_good',
    authorId: 't2_app',
    postId: 't3_race',
    parentId: 't3_race',
    body: 'Frozen winner text',
  };
  for (const patch of [
    { authorId: 't2_impostor' },
    { postId: 't3_other' },
    { parentId: 't1_reply' },
    { body: 'Different text' },
  ])
    assert.equal(
      findWinnerComment(
        [{ ...good, ...patch }],
        't2_app',
        't3_race',
        good.body
      ),
      undefined
    );
  assert.equal(
    findWinnerComment(
      [{ ...good, authorId: 't2_other' }, good],
      't2_app',
      't3_race',
      good.body
    ),
    't1_good'
  );
});

// Private in-memory integration: the moderator switch feeds the same durable
// gate consumed by the scheduler. No Reddit API or real standings are used.
test('installation activation excludes yesterday and retained prior-day activation permits exactly one comment', async () => {
  const gate = winnerGateKey('t5_home');
  for (const activatedAt of [midnight + 300000, midnight - 3600000]) {
    const f = setup();
    await syncWinnerRolloutGate({
      subredditId: 't5_home',
      now: () => activatedAt,
      readEnabled: async () => true,
      store: {
        read: () => f.store.get(gate),
        compareAndSwap: async (expected, next) => {
          if ((await f.store.get(gate)) !== expected) return false;
          f.store.rawSet(gate, next);
          return true;
        },
      },
    });
    await Promise.all([f.run(), f.run()]);
    assert.equal(f.count(), activatedAt < midnight ? 1 : 0);
  }
});
