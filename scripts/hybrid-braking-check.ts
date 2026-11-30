import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import {
  CURVED_HYBRID_COURSE_VERSION,
  HYBRID_COURSE_VERSION,
} from '../src/shared/experimental-course-version';
import { generateHybridCircuit } from '../src/shared/hybrid-course-generator';
import { SIMULATION_HZ } from '../src/shared/simulation';
import type { Track } from '../src/shared/track';
import { replayPolicy, type Policy } from './lib/braking-validation';
import {
  canonicalHash,
  driveCourse,
  lookaheadPolicy,
  quantile,
} from './lib/course-evaluation';

const [
  destination = '/tmp/hybrid-braking-ablation.json',
  count = '60',
  variant = 'v2',
] = process.argv.slice(2);
const days = Number(count);
assert(Number.isSafeInteger(days) && days >= 1 && days <= 200);
assert(variant === 'v1' || variant === 'v2');
const version =
  variant === 'v1' ? HYBRID_COURSE_VERSION : CURVED_HYBRID_COURSE_VERSION;
const impactTicks = SIMULATION_HZ * 0.25;
const samples = new Set(['2026-12-02', '2026-12-05', '2026-12-06']);

type Run = ReturnType<typeof driveCourse>;
type BrakeZone = Run['brakeZones'][number];
type DistanceWindow = Pick<BrakeZone, 'startS' | 'endS'>;
type Outcome =
  | 'recovery-or-missed-gap'
  | 'unfinished'
  | 'extra-runoff'
  | 'slower'
  | 'negligible'
  | 'faster';

function inZone(distance: number, zone: DistanceWindow): boolean {
  return distance >= zone.startS && distance < zone.endS;
}

/** Anchor the rest of the tape to the same corners even if the car arrives early. */
function distancePolicy(inputs: Run['inputs'], omitted?: BrakeZone): Policy {
  let index = 0;
  let held = false;
  return (state) => {
    for (; inputs[index] && inputs[index]!.s <= state.distance; index++) {
      held = inputs[index]!.held;
    }
    return held || (omitted !== undefined && inZone(state.distance, omitted));
  };
}

function gapMisses(run: Run): number {
  return run.gapFlights.filter(
    (flight) =>
      flight.landedS === null ||
      (flight.landingEdgeClearance ?? -1) < 0 ||
      flight.recoveries > 0
  ).length;
}

function classify(
  baseline: Run,
  trial: Run,
  deltaTicks: number | null,
  extraOffRoadTicks: number
): Outcome {
  if (
    trial.recoveryCount > baseline.recoveryCount ||
    gapMisses(trial) > gapMisses(baseline)
  )
    return 'recovery-or-missed-gap';
  if (deltaTicks === null) return 'unfinished';
  if (extraOffRoadTicks >= impactTicks) return 'extra-runoff';
  if (deltaTicks >= impactTicks) return 'slower';
  if (deltaTicks <= -impactTicks) return 'faster';
  return 'negligible';
}

function ablateBraking(track: Track, baseline: Run, responsive?: () => Policy) {
  const finishTicks = baseline.finishTicks;
  assert(finishTicks !== null);
  assert.equal(baseline.recoveryCount, 0);
  assert.equal(gapMisses(baseline), 0);
  const reference = driveCourse(
    track,
    responsive?.() ?? distancePolicy(baseline.inputs)
  );
  assert.deepEqual(
    reference.inputs,
    baseline.inputs,
    'Distance anchor changed an input'
  );
  assert.deepEqual(
    reference.profile,
    baseline.profile,
    'Distance anchor changed the reference trajectory'
  );
  assert.equal(reference.finishTicks, finishTicks);

  let safetyEvents = 0;
  let extraRunoffEvents = 0;
  let paceOnlyEvents = 0;
  let unfinished = 0;
  let fasterWithout = 0;
  let previousEnd = { tick: 0, s: 0 };
  let longestWindow = { ticks: 0, startS: 0, endS: 0 };
  function recordWindow(endTick: number, endS: number) {
    const ticks = endTick - previousEnd.tick;
    if (ticks > longestWindow.ticks)
      longestWindow = { ticks, startS: previousEnd.s, endS };
  }
  const zones = baseline.brakeZones.map((zone) => {
    const controller = responsive?.();
    const policy: Policy = controller
      ? (state, held) => inZone(state.distance, zone) || controller(state, held)
      : distancePolicy(baseline.inputs, zone);
    const trial = driveCourse(track, policy);
    const deltaTicks =
      trial.finishTicks === null ? null : trial.finishTicks - finishTicks;
    const extraOffRoadTicks = trial.offRoadTicks - baseline.offRoadTicks;
    const outcome = classify(baseline, trial, deltaTicks, extraOffRoadTicks);
    if (outcome === 'recovery-or-missed-gap') safetyEvents++;
    if (deltaTicks === null) unfinished++;
    if (outcome === 'extra-runoff') extraRunoffEvents++;
    if (outcome === 'slower') paceOnlyEvents++;
    if (outcome === 'faster') fasterWithout++;
    if (
      outcome === 'recovery-or-missed-gap' ||
      outcome === 'extra-runoff' ||
      outcome === 'slower'
    ) {
      recordWindow(zone.startTick, zone.startS);
      previousEnd = { tick: zone.endTick, s: zone.endS };
    }
    return {
      ...zone,
      outcome,
      deltaTicks,
      extraOffRoadTicks,
      addedRecoveries: trial.recoveryCount - baseline.recoveryCount,
      addedMissedGaps: gapMisses(trial) - gapMisses(baseline),
    };
  });
  recordWindow(finishTicks, track.totalLength);
  const consequential = safetyEvents + extraRunoffEvents + paceOnlyEvents;
  return {
    metrics: {
      lapSeconds: finishTicks / SIMULATION_HZ,
      observedZones: zones.length,
      consequential,
      safetyEvents,
      extraRunoffEvents,
      paceOnlyEvents,
      unfinished,
      fasterWithout,
      secondsPerConsequentialZone: consequential
        ? finishTicks / SIMULATION_HZ / consequential
        : null,
      longestBetweenConsequentialSeconds: longestWindow.ticks / SIMULATION_HZ,
      longestHeldSeconds: baseline.longestThrottleSeconds,
    },
    zones,
    longestWindow,
  };
}

/** Small releases may substitute for one another. Remove the whole stretch too. */
function probeFullThrottle(
  track: Track,
  baseline: Run,
  controller: Policy,
  window: DistanceWindow
) {
  assert(baseline.finishTicks !== null);
  let enterTick: number | undefined;
  let exitTick: number | undefined;
  const trial = driveCourse(track, (state, held) => {
    if (inZone(state.distance, window)) {
      enterTick ??= state.tick;
      return true;
    }
    if (enterTick !== undefined) exitTick ??= state.tick;
    return controller(state, held);
  });
  const endTick = exitTick ?? trial.finishTicks;
  const fullThrottleTicks =
    enterTick === undefined || endTick === null ? null : endTick - enterTick;
  const deltaTicks =
    trial.finishTicks === null
      ? null
      : trial.finishTicks - baseline.finishTicks;
  const extraOffRoadTicks = trial.offRoadTicks - baseline.offRoadTicks;
  return {
    startS: window.startS,
    endS: window.endS,
    fullThrottleTicks,
    deltaTicks,
    extraOffRoadTicks,
    outcome: classify(baseline, trial, deltaTicks, extraOffRoadTicks),
  };
}

type Audit = ReturnType<typeof ablateBraking>;
type Course = {
  day: string;
  seed: string;
  trackHash: string;
  searched: Audit['metrics'];
  adaptive: Audit['metrics'] | null;
  longestWindowProbe: ReturnType<typeof probeFullThrottle> | null;
};
const courses: Course[] = [];
const sampleZones: {
  day: string;
  searched: Audit['zones'];
  adaptive: Audit['zones'] | null;
}[] = [];
const generationFailures: string[] = [];
const adaptiveFailures: {
  seed: string;
  finished: boolean;
  recoveries: number;
  gapMisses: number;
}[] = [];

for (let offset = 0; offset < days; offset++) {
  const day = new Date(Date.UTC(2026, 11, 2 + offset))
    .toISOString()
    .slice(0, 10);
  const seed = `daily:t5_kyc33w:${day}`;
  let generated: ReturnType<typeof generateHybridCircuit>;
  try {
    generated = generateHybridCircuit(seed, version);
  } catch (error) {
    if (!(
      error instanceof Error &&
      error.message.startsWith('Playground course failed bounded generation (')
    ))
      throw error;
    generationFailures.push(seed);
    continue;
  }
  const { track, quality } = generated;
  assert(quality.metrics && quality.fastReplay);
  const searchedRun = driveCourse(
    track,
    replayPolicy({ replay: quality.fastReplay, summary: quality.metrics.fast })
  );
  assert.equal(searchedRun.finishTicks, quality.fastReplay.endTick);
  const searched = ablateBraking(track, searchedRun);
  const responsive = () => lookaheadPolicy(track, -5);
  const adaptiveRun = driveCourse(track, responsive());
  const misses = gapMisses(adaptiveRun);
  const safeAdaptive =
    adaptiveRun.finishTicks !== null && !adaptiveRun.recoveryCount && !misses;
  const adaptive = safeAdaptive
    ? ablateBraking(track, adaptiveRun, responsive)
    : null;
  if (!adaptive)
    adaptiveFailures.push({
      seed,
      finished: adaptiveRun.finishTicks !== null,
      recoveries: adaptiveRun.recoveryCount,
      gapMisses: misses,
    });
  courses.push({
    day,
    seed,
    trackHash: canonicalHash(track),
    searched: searched.metrics,
    adaptive: adaptive?.metrics ?? null,
    longestWindowProbe: adaptive
      ? probeFullThrottle(
          track,
          adaptiveRun,
          responsive(),
          adaptive.longestWindow
        )
      : null,
  });
  if (samples.has(day))
    sampleZones.push({
      day,
      searched: searched.zones,
      adaptive: adaptive?.zones ?? null,
    });
  if ((offset + 1) % 10 === 0)
    console.log(`Checked ${offset + 1}/${days} hybrid seeds`);
}
assert(courses.length);

function summarize(policy: 'searched' | 'adaptive') {
  const series = new Map<string, number[]>();
  for (const course of courses) {
    const metrics = course[policy];
    if (!metrics) continue;
    for (const [key, value] of Object.entries(metrics)) {
      const values = series.get(key) ?? [];
      if (typeof value === 'number') values.push(value);
      series.set(key, values);
    }
  }
  return Object.fromEntries(
    Array.from(series, ([key, values]) => [
      key,
      {
        minimum: quantile(values, 0),
        median: quantile(values, 0.5),
        p90: quantile(values, 0.9),
        maximum: quantile(values, 1),
      },
    ])
  );
}

const totals = {
  searched: summarize('searched'),
  adaptive: summarize('adaptive'),
};
await writeFile(
  destination,
  await format(
    JSON.stringify({
      requested: days,
      accepted: courses.length,
      generationFailures,
      ...(adaptiveFailures.length ? { adaptiveFailures } : {}),
      thresholdSeconds: impactTicks / SIMULATION_HZ,
      testedOmissions: courses.reduce(
        (sum, row) =>
          sum + row.searched.observedZones + (row.adaptive?.observedZones ?? 0),
        0
      ),
      totals,
      courses,
      sampleZones,
    }),
    { parser: 'json' }
  )
);
console.log(totals);
