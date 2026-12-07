import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthlyDailyFamily } from '../../src/shared/monthly-daily-course';
import { monthlyCourseCutoffs } from '../../src/server/core/course-rollout';

const day = (offset: number) =>
  new Date(Date.UTC(2026, 11, 18 + offset)).toISOString().slice(0, 10);

test('monthly rotation retains its original types, does not repeat weekly and staggers the new types', () => {
  const patterns = new Set<string>();
  for (let block = -12; block < 36; block++) {
    const rows = Array.from({ length: 30 }, (_, i) =>
      monthlyDailyFamily(day(block * 30 + i))
    );
    assert.equal(
      new Set(rows).size,
      block === 1 ? 14 : block === 2 || block === 3 ? 13 : block >= 2 ? 12 : 7
    );
    for (let i = 1; i < rows.length; i++) assert.notEqual(rows[i], rows[i - 1]);
    assert.notEqual(rows.at(-1), monthlyDailyFamily(day((block + 1) * 30)));
    for (let i = 0; i <= rows.length - 14; i++) {
      assert.notDeepEqual(rows.slice(i, i + 7), rows.slice(i + 7, i + 14));
    }
    const key = rows.join('/');
    assert(!patterns.has(key));
    patterns.add(key);
  }
  assert.equal(monthlyDailyFamily('2027-01-17'), 'folded-eight');
  assert.equal(monthlyDailyFamily('2027-01-20'), 'corkscrew-hill');
  assert.equal(monthlyDailyFamily('2027-01-23'), 'boomerang-gap');
  assert.equal(monthlyDailyFamily('2027-02-03'), 'braided-bridges');
  assert.equal(monthlyDailyFamily('2027-02-06'), 'paperclip');
  assert.equal(monthlyDailyFamily('2027-02-08'), 'lightning-bolt');
  assert.equal(monthlyDailyFamily('2027-02-11'), 'pretzel');
  assert.throws(() => monthlyDailyFamily('2027-02-30'));
});

for (const prior of ['active', 'paused', 'never']) {
  test(`monthly recipe starts next UTC day and preserves ${prior} legacy metadata`, async () => {
    const subredditId = 't5_home';
    let raw: string | undefined;
    let now = Date.parse('2026-12-17T23:59:59Z');
    const legacy =
      prior === 'never'
        ? undefined
        : JSON.stringify({
            schemaVersion: 1,
            subredditId,
            enabled: prior === 'active',
            fromDay: '2026-12-10',
          });
    const read = () =>
      monthlyCourseCutoffs({
        subredditId,
        now: () => now,
        previousStore: { read: async () => legacy },
        store: {
          read: async () => raw,
          compareAndSwap: async (expected, next) => {
            if (raw !== expected) return false;
            raw = next;
            return true;
          },
        },
      });
    const observed = {
      previousMixedFromDay: prior === 'active' ? '2026-12-10' : undefined,
      monthlyFromDay: '2026-12-18',
    };
    assert.deepEqual(await Promise.all([read(), read(), read()]), [
      observed,
      observed,
      observed,
    ]);
    now = Date.parse('2026-12-20T00:00:00Z');
    assert.deepEqual(await read(), observed);
  });
}
