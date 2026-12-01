import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncWinnerRolloutGate } from '../../src/server/core/winner-rollout';
const noon = Date.parse('2026-12-01T12:00:00Z');
function fixture() {
  let raw: string | undefined,
    enabled: unknown = false,
    now = noon,
    conflicts = 0;
  const run = () =>
    syncWinnerRolloutGate({
      subredditId: 't5_home',
      now: () => now,
      readEnabled: async () => enabled,
      store: {
        read: async () => raw,
        compareAndSwap: async (expected, next) => {
          if (conflicts-- > 0) return false;
          if (expected !== raw) return false;
          raw = next;
          return true;
        },
      },
    });
  return {
    run,
    value: () => raw,
    set: (v: unknown) => (enabled = v),
    clock: (v: number) => (now = v),
    conflict: () => (conflicts = 1),
  };
}
test('flag defaults off, concurrent activation records one stable current timestamp, disable and reenable reset admission date', async () => {
  const f = fixture();
  assert.equal(await f.run(), false);
  assert.equal(f.value(), undefined);
  f.set(true);
  await Promise.all([f.run(), f.run()]);
  const first = f.value();
  assert.ok(first);
  assert.equal(JSON.parse(first).enabledAtMs, noon);
  f.clock(noon + 86400000);
  await f.run();
  assert.equal(f.value(), first);
  f.set(false);
  assert.equal(await f.run(), false);
  f.set(true);
  assert.equal(await f.run(), true);
  assert.equal(JSON.parse(f.value()!).enabledAtMs, noon + 86400000);
});
test('nonboolean flags stay disabled; CAS conflict retries, exact subreddit binding remains in the gate', async () => {
  const f = fixture();
  f.set('true');
  assert.equal(await f.run(), false);
  f.set(true);
  f.conflict();
  assert.equal(await f.run(), true);
  assert.equal(JSON.parse(f.value()!).subredditId, 't5_home');
});
