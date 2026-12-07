import assert from 'node:assert/strict';
import test from 'node:test';
import { createOvalTrack } from '../../src/shared/track-authoring';
import {
  paceCarFinishTicks,
  paceCarTimePosition,
} from '../../src/shared/pace-car';
import type { LeaderboardRow } from '../../src/shared/leaderboard';

const row = (finishTicks: number, rank: number): LeaderboardRow => ({
  username: 'Human',
  finishTicks,
  rank,
  isSelf: false,
});

test('bot time compares against real rows without altering official ranks', () => {
  const top = [row(200, 1), row(200, 1), row(320, 3)];
  const copy = structuredClone(top);
  assert.equal(paceCarTimePosition(200, top), 1);
  assert.equal(paceCarTimePosition(201, top), 3);
  assert.equal(paceCarTimePosition(320, top), 3);
  assert.equal(paceCarTimePosition(400, top), 4);
  assert.equal(paceCarTimePosition(400, []), 1);
  assert.deepEqual(top, copy);
});

test('does not guess below a truncated window', () => {
  const top = Array.from({ length: 20 }, (_, i) => row(120 + i, i + 1));
  assert.equal(paceCarTimePosition(139, top), 20);
  assert.equal(paceCarTimePosition(140, top), null);
});

test('a deterministic time comes from the verifier on the actual track', () => {
  const track = createOvalTrack({ radiusX: 60, radiusZ: 75 });
  const time = paceCarFinishTicks(track);
  assert.ok(time && time > 0);
  assert.equal(time, paceCarFinishTicks(track));
});
