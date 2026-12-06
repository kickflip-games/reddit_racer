import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createDailyChallengeRecord } from '../src/shared/daily-challenge';
import {
  generateMonthlyDailyCourse,
  monthlyDailyFamily,
} from '../src/shared/monthly-daily-course';
import {
  findTrackCrossings,
  crossingHeadroom,
} from '../src/shared/track-crossings';
import { runReplay } from '../src/shared/replay';
import {
  prepareRace,
  raceInputTick,
  startRace,
  stepRace,
} from '../src/shared/race-rules';

const day = process.argv[2];
const out = process.argv[3];
assert(day && out);
const requestedSeed = `daily:t5_kyc33w:${day}`;
const family = monthlyDailyFamily(day);
let reserve = false;
let generated;
try {
  generated = generateMonthlyDailyCourse(requestedSeed, day);
} catch (e) {
  console.error(day, String(e));
  reserve = true;
  generated = generateMonthlyDailyCourse(requestedSeed, day, true);
}
const { track, quality, diagnostics } = generated;
const { fastReplay: replay, metrics } = quality;
assert(replay && metrics);
const record = await createDailyChallengeRecord({
  subredditId: 't5_kyc33w',
  day,
  requestedSeed,
  createdAtMs: Date.parse(day + 'T00:05:00Z'),
  generated,
  generatorFallback: reserve,
});
const result = runReplay(track, replay);
assert.equal(result.finishTicks, metrics.fast.finishTicks);
assert(metrics.cautious.finished);
let state = startRace(prepareRace(track));
let j = 0,
  held = false;
const lifts = [];
const flights: { from: number; to: number; duration: number }[] = [];
let flight = { from: 0, to: 0, duration: 0 };
while (state.phase === 'countdown' || state.phase === 'racing') {
  const transition = replay.transitions[j];
  if (transition && transition.tick === raceInputTick(state)) {
    held = transition.held;
    if (
      !held &&
      transition.tick >= 0 &&
      (replay.transitions[j + 1]?.tick ?? replay.endTick) - transition.tick >=
        12
    )
      lifts.push(state.simulation.distance);
    j++;
  }
  state = stepRace(track, state, held);
  if (state.simulation.vertical?.airborne) {
    if (!flight.duration) flight.from = state.simulation.distance;
    flight.to = state.simulation.distance;
    flight.duration++;
  } else if (flight.duration) {
    flights.push(flight);
    flight = { from: 0, to: 0, duration: 0 };
  }
}
const crossings = findTrackCrossings(track);
const headroom = crossings.length ? crossingHeadroom(track) : null;
const routeMatches =
  family === 'boomerang-gap'
    ? track.jumps?.length === 1
    : crossings.length === 1 &&
      (family !== 'braided-bridges' ||
        crossings[0]!.lowerS < crossings[0]!.upperS);
const output = {
  day,
  family,
  track,
  jumps: track.jumps ?? [],
  metrics,
  lifts,
  flights,
  crossings,
  headroom,
  attempts: diagnostics.attempts,
  reserve,
  routeMatches,
  trackHash: record.trackHash,
};
writeFileSync(out, JSON.stringify(output));
assert(routeMatches);
console.log(
  day,
  family,
  diagnostics.attempts,
  Number(metrics.fast.seconds?.toFixed(2)),
  metrics.meaningfulLifts,
  reserve
);
