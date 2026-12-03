import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatResultTicks,
  resultPosition,
} from '../../src/client/result-presentation';
import type { LeaderboardView } from '../../src/shared/leaderboard';
import type { VerifiedRunResponse } from '../../src/shared/ranked-race';
const receipt: VerifiedRunResponse = {
  sessionId: '00000000-0000-4000-8000-000000000001',
  challengeId: 't5_ui:2026-12-03',
  challengeHash: 'a'.repeat(64),
  finishTicks: 3625,
  simulationHz: 120,
  finishTimeMs: (3625 / 120) * 1000,
  verifiedAtMs: 1000,
};
function fixture(): LeaderboardView {
  const me = { username: 'QA', finishTicks: 3625, rank: 1, isSelf: true };
  return {
    challengeId: receipt.challengeId,
    challengeHash: receipt.challengeHash,
    day: '2026-12-03',
    simulationHz: 120,
    serverNowMs: 1000,
    retainedUntilMs: 2000,
    status: 'available',
    viewer: 'signed-in',
    top: [me],
    me,
    nearby: [me],
    outcome: {
      sessionId: receipt.sessionId,
      previousBestTicks: 3745,
      personalBestTicks: 3625,
      isPersonalBest: true,
      improvementTicks: 120,
    },
  };
}
test('result precision is exact to displayed milliseconds without changing ticks', () => {
  assert.equal(formatResultTicks(3625), '30.208');
  assert.equal(formatResultTicks(3626), '30.217');
});
test('a PB shows current rank and only its improvement, not a repeated best time', () => {
  assert.deepEqual(resultPosition(fixture(), receipt), {
    rank: '#1',
    label: 'today',
    kicker: 'Personal best',
    delta: '1.000s faster',
  });
});
test('a slower lap explicitly labels the saved best rank; a tied lap remains a current best', () => {
  const v = fixture();
  assert(v.me && v.outcome);
  v.me.finishTicks = 3505;
  v.outcome = {
    ...v.outcome,
    personalBestTicks: 3505,
    previousBestTicks: 3505,
    isPersonalBest: false,
    improvementTicks: 0,
  };
  assert.deepEqual(resultPosition(v, receipt), {
    rank: '#1',
    label: 'best rank',
    kicker: 'Lap complete',
    delta: '+1.000s from best',
  });
  const tied = fixture();
  assert(tied.outcome);
  tied.outcome = {
    ...tied.outcome,
    previousBestTicks: 3625,
    isPersonalBest: false,
    improvementTicks: 0,
  };
  tied.top.push({
    username: 'Other',
    finishTicks: 3625,
    rank: 1,
    isSelf: false,
  });
  assert.equal(resultPosition(tied, receipt)?.label, 'today · tied');
  assert.equal(resultPosition(tied, receipt)?.delta, 'Tied your best');
});
test('practice, pending, missing receipt and mismatched saved results never borrow an old rank', () => {
  const v = fixture();
  assert.equal(resultPosition(v, undefined), null);
  for (const patch of [
    { viewer: 'signed-out' as const },
    { status: 'expired' as const },
    { outcome: null },
    { challengeHash: 'b'.repeat(64) },
    { me: null },
  ])
    assert.equal(resultPosition({ ...v, ...patch }, receipt), null);
  assert.equal(
    resultPosition(v, {
      ...receipt,
      sessionId: '00000000-0000-4000-8000-000000000002',
    }),
    null
  );
});
