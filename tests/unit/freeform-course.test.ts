import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateMonthlyDailyCourse,
  monthlyDailyFamily,
} from '../../src/shared/monthly-daily-course';
import {
  findTrackCrossings,
  crossingHeadroom,
} from '../../src/shared/track-crossings';
import { runReplay } from '../../src/shared/replay';

for (const [day, family] of [
  ['2027-02-06', 'paperclip'],
  ['2027-02-08', 'lightning-bolt'],
  ['2027-02-11', 'pretzel'],
]) {
  test(`${family} closes cleanly and the actual scheduled primary completes a scored lap`, () => {
    assert.equal(monthlyDailyFamily(day!), family);
    const r = generateMonthlyDailyCourse(`daily:t5_kyc33w:${day}`, day!);
    const q = r.quality;
    assert(q.valid && q.metrics && q.fastReplay);
    assert.equal(q.metrics.cautious.recoveryCount, 0);
    assert(q.metrics.meaningfulLifts >= 4);
    assert((q.metrics.fast.airborneTicks ?? 0) > 0);
    assert.equal(
      runReplay(r.track, q.fastReplay).finishTicks,
      q.metrics.fast.finishTicks
    );
    const crossings = findTrackCrossings(r.track);
    if (family === 'pretzel') {
      assert.equal(crossings.length, 1);
      assert(crossingHeadroom(r.track) >= 7);
      assert((crossings[0]?.angle ?? 0) >= 0.55);
    } else {
      assert.equal(crossings.length, 0);
    }
  });
}
