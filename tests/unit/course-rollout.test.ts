import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mixedCourseStartDay } from '../../src/server/core/course-rollout';
import {
  MIXED_DAILY_CALENDAR,
  mixedDailyFamily,
} from '../../src/shared/mixed-daily-course';
test('full UTC weeks retain two normal days; every family appears in each fortnight and neighbors differ', () => {
  assert.equal(MIXED_DAILY_CALENDAR.length, 14);
  assert.equal(new Set(MIXED_DAILY_CALENDAR).size, 9);
  for (let week = 0; week < 52; week++) {
    const days = Array.from({ length: 7 }, (_, i) =>
      new Date(Date.UTC(2026, 11, 7 + week * 7 + i)).toISOString().slice(0, 10)
    );
    assert.equal(
      days.filter((day) => mixedDailyFamily(day) === 'normal').length,
      2
    );
    for (const day of days) {
      const next = new Date(Date.parse(day) + 86400000)
        .toISOString()
        .slice(0, 10);
      assert.notEqual(mixedDailyFamily(day), mixedDailyFamily(next));
    }
  }
  assert.throws(() => mixedDailyFamily('2026-02-30'));
});
test('default off, concurrent first activation is next UTC date, pause/re-enable never admits today', async () => {
  let raw: string | undefined,
    enabled: unknown = false,
    now = Date.parse('2026-12-01T23:59:59Z');
  const run = () =>
    mixedCourseStartDay({
      subredditId: 't5_home',
      now: () => now,
      readEnabled: async () => enabled,
      store: {
        read: async () => raw,
        compareAndSwap: async (expected, next) => {
          if (raw !== expected) return false;
          raw = next;
          return true;
        },
      },
    });
  assert.equal(await run(), undefined);
  assert.equal(raw, undefined);
  enabled = 'true';
  assert.equal(await run(), undefined);
  enabled = true;
  assert.deepEqual(await Promise.all([run(), run()]), [
    '2026-12-02',
    '2026-12-02',
  ]);
  now = Date.parse('2026-12-03T12:00:00Z');
  assert.equal(await run(), '2026-12-02');
  enabled = false;
  assert.equal(await run(), undefined);
  enabled = true;
  assert.equal(await run(), '2026-12-04');
  const readRaw = (): string | undefined => raw;
  raw = readRaw()?.replace('t5_home', 't5_other');
  await assert.rejects(run());
});
