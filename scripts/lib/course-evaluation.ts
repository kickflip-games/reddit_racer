import { createHash } from 'node:crypto';
import {
  createJumpFlights,
  observeJumpFlights,
} from '../../src/shared/jump-flight';
import { createRacingState, stepRace } from '../../src/shared/race-rules';
import { handlingForTrack } from '../../src/shared/scored-runtime';
import {
  sampleTrack,
  serializeTrack,
  type Track,
} from '../../src/shared/track';
import {
  MAX_SIMULATION_TICKS,
  SIMULATION_HZ,
  type SimulationState,
} from '../../src/shared/simulation';
import { envelopePolicy, type Policy } from './braking-validation';

const MOVING_BRAKE_TICKS = 12;
const BETWEEN_BRAKING_TICKS = 60;
const SHAPE_POINTS = 64;
export const CURVATURE_EDGES = [0.004, 0.02, 0.04, 0.07];

type Flight = {
  startTick: number;
  endTick: number;
  startS: number;
  endS: number;
  launchSpeed: number;
  peakClearance: number;
  landSpeed: number | null;
  offRoad: boolean;
  recovered: boolean;
};
type BrakeZone = {
  startTick: number;
  endTick: number;
  startS: number;
  endS: number;
  brakingTicks: number;
};

export function quantile(values: number[], fraction: number): number | null {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const index = (ordered.length - 1) * fraction;
  const start = Math.floor(index);
  return (
    ordered[start]! +
    (ordered[Math.ceil(index)]! - ordered[start]!) * (index - start)
  );
}

export function canonicalHash(track: Track): string {
  return createHash('sha256').update(serializeTrack(track)).digest('hex');
}

export function driveCourse(track: Track, policy: Policy) {
  let race = createRacingState(track);
  let heldTicks = 0;
  let heldStreak = 0;
  let longestThrottleTicks = 0;
  let previousHeld = false;
  let offRoadTicks = 0;
  let recoveryTicks = 0;
  let movingBrakeTicks = 0;
  let activeBrake: BrakeZone | undefined;
  const brakeZones: BrakeZone[] = [];
  let activeFlight: Flight | undefined;
  const flights: Flight[] = [];
  const gapFlights = createJumpFlights(track);
  const crashes: { tick: number; s: number; kind: 'gap' | 'off-road' }[] = [];
  const inputs: { tick: number; s: number; held: boolean }[] = [];
  const profile: [s: number, tick: number, speed: number][] = [[0, 0, 0]];
  const sectors = Math.ceil(track.totalLength / 25);
  const boundaries = Array.from(
    { length: sectors },
    (_, i) => ((i + 1) * track.totalLength) / sectors
  );
  const sectorSplits: number[] = [0];

  while (
    race.phase === 'racing' &&
    race.simulation.tick < MAX_SIMULATION_TICKS
  ) {
    const previous = race.simulation;
    const held = policy(previous, previousHeld);
    if (held !== previousHeld || previous.tick === 0) {
      inputs.push({ tick: previous.tick, s: previous.distance, held });
    }
    previousHeld = held;
    race = stepRace(track, race, held);
    const next = race.simulation;
    if (next.tick === previous.tick) break;
    if (gapFlights.length)
      observeJumpFlights(track, gapFlights, previous, next);

    if (held) {
      heldTicks++;
      heldStreak++;
      longestThrottleTicks = Math.max(longestThrottleTicks, heldStreak);
    } else {
      heldStreak = 0;
      if (
        !previous.vertical?.airborne &&
        !previous.recovering &&
        previous.speed > 1 &&
        next.speed < previous.speed
      ) {
        // Merge short control pulses through the same approach into one event.
        if (
          !activeBrake ||
          next.tick - activeBrake.endTick > BETWEEN_BRAKING_TICKS
        ) {
          if (activeBrake && activeBrake.brakingTicks >= MOVING_BRAKE_TICKS)
            brakeZones.push(activeBrake);
          activeBrake = {
            startTick: previous.tick,
            endTick: next.tick,
            startS: previous.distance,
            endS: next.distance,
            brakingTicks: 0,
          };
        }
        activeBrake.endTick = next.tick;
        activeBrake.endS = next.distance;
        activeBrake.brakingTicks++;
        movingBrakeTicks++;
      }
    }
    if (next.offRoad) offRoadTicks++;
    if (previous.recovering || next.recovering) recoveryTicks++;

    const recoveryStarted = next.recoveryCount > previous.recoveryCount;
    if (recoveryStarted) {
      crashes.push({
        tick: next.tick,
        s: previous.distance,
        kind:
          next.distance - previous.distance >
          handlingForTrack(track).maximumSpeed / SIMULATION_HZ + 0.000002
            ? 'gap'
            : 'off-road',
      });
    }
    if (next.vertical?.airborne && !previous.vertical?.airborne) {
      activeFlight = {
        startTick: previous.tick,
        endTick: next.tick,
        startS: previous.distance,
        endS: next.distance,
        launchSpeed: next.speed,
        peakClearance: 0,
        landSpeed: null,
        offRoad: previous.offRoad,
        recovered: false,
      };
      flights.push(activeFlight);
    }
    if (activeFlight) {
      activeFlight.endTick = next.tick;
      activeFlight.endS = next.distance;
      activeFlight.offRoad ||= next.offRoad;
      activeFlight.recovered ||= recoveryStarted;
      activeFlight.peakClearance = Math.max(
        activeFlight.peakClearance,
        (next.vertical?.height ?? 0) -
          (sampleTrack(track, next.distance).y ?? 0)
      );
      if (recoveryStarted || !next.vertical?.airborne) {
        if (!recoveryStarted) activeFlight.landSpeed = next.speed;
        activeFlight = undefined;
      }
    }

    let nextBoundary = boundaries[sectorSplits.length - 1];
    while (nextBoundary !== undefined && next.distance >= nextBoundary) {
      sectorSplits.push(next.tick);
      nextBoundary = boundaries[sectorSplits.length - 1];
    }
    if (next.tick % 12 === 0 || race.phase !== 'racing')
      profile.push([next.distance, next.tick, next.speed]);
  }

  const elapsedTicks = race.simulation.tick;
  if (activeBrake && activeBrake.brakingTicks >= MOVING_BRAKE_TICKS)
    brakeZones.push(activeBrake);
  const airtimeSeconds = flights.reduce(
    (sum, flight) => sum + flightDuration(flight),
    0
  );
  const finished = race.phase === 'finished';
  return {
    finishTicks: finished ? elapsedTicks : null,
    finishSeconds: finished ? elapsedTicks / SIMULATION_HZ : null,
    stoppedAt: race.simulation.distance,
    abandonReason: finished ? null : (race.abandonReason ?? 'time-limit'),
    heldFraction: heldTicks / elapsedTicks,
    releasedFraction: 1 - heldTicks / elapsedTicks,
    movingBrakeFraction: movingBrakeTicks / elapsedTicks,
    meaningfulBrakes: brakeZones.length,
    brakeZones,
    longestThrottleSeconds: longestThrottleTicks / SIMULATION_HZ,
    airtimeSeconds,
    flights,
    gapFlights,
    cleanAirEvents: flights.filter(isCleanFlight).length,
    airborneEvents: flights.length,
    recoveryCount: crashes.length,
    recoverySeconds: recoveryTicks / SIMULATION_HZ,
    offRoadFraction: offRoadTicks / elapsedTicks,
    offRoadTicks,
    crashes,
    sectorSplits,
    inputs,
    profile,
  };
}

export function flightDuration(flight: Flight): number {
  return (flight.endTick - flight.startTick) / SIMULATION_HZ;
}

function isCleanFlight(flight: Flight): boolean {
  return (
    !flight.offRoad &&
    !flight.recovered &&
    flight.landSpeed !== null &&
    flightDuration(flight) >= 0.1 &&
    flight.peakClearance >= 0.05
  );
}

type DrivingResult = ReturnType<typeof driveCourse>;
export function recoveryFreeGain(
  track: Track,
  hold: DrivingResult,
  controlled: DrivingResult
) {
  const sectors = Math.ceil(track.totalLength / 25);
  const excluded = new Set<number>();
  for (const crash of [...hold.crashes, ...controlled.crashes]) {
    const sector = Math.floor((crash.s / track.totalLength) * sectors);
    excluded.add(sector);
    excluded.add(sector + 1);
  }
  let ticks = 0;
  let compared = 0;
  let faster = 0;
  for (let sector = 0; sector < sectors; sector++) {
    const a = hold.sectorSplits[sector],
      b = hold.sectorSplits[sector + 1];
    const c = controlled.sectorSplits[sector],
      d = controlled.sectorSplits[sector + 1];
    if (
      excluded.has(sector) ||
      a === undefined ||
      b === undefined ||
      c === undefined ||
      d === undefined
    )
      continue;
    const gain = b - a - (d - c);
    ticks += gain;
    if (gain > 0) faster++;
    compared++;
  }
  return {
    seconds: compared ? ticks / SIMULATION_HZ : null,
    compared,
    faster,
    total: sectors,
  };
}

export function rateCurvature(track: Track) {
  const curvatures = Array.from({ length: 256 }, (_, i) =>
    Math.abs(sampleTrack(track, (i * track.totalLength) / 256).curvature)
  );
  const histogram = CURVATURE_EDGES.concat(Infinity).map((edge, index) => {
    const lower = CURVATURE_EDGES[index - 1] ?? 0;
    return (
      curvatures.filter((k) => k >= lower && k < edge).length /
      curvatures.length
    );
  });
  return {
    histogram,
    p90: quantile(curvatures, 0.9),
    max: Math.max(...curvatures),
  };
}

// Study comparison only. Center + unit RMS radius remove absolute position and scale.
export function trackShape(track: Track) {
  const points = Array.from({ length: SHAPE_POINTS }, (_, i) =>
    sampleTrack(track, (i * track.totalLength) / SHAPE_POINTS)
  );
  const centerX =
    points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const centerZ =
    points.reduce((sum, point) => sum + point.z, 0) / points.length;
  const radius = Math.sqrt(
    points.reduce(
      (sum, point) => sum + (point.x - centerX) ** 2 + (point.z - centerZ) ** 2,
      0
    ) / points.length
  );
  return points.map(({ x, z }) => ({
    x: (x - centerX) / radius,
    z: (z - centerZ) / radius,
  }));
}

export function shapeDistance(
  left: ReturnType<typeof trackShape>,
  right: ReturnType<typeof trackShape>
) {
  let best = 0;
  const count = left.length;
  // Test both directions and mirrored shapes. For each alignment, the magnitude
  // of the complex dot product gives the best-fitting planar rotation.
  for (const direction of [-1, 1]) {
    for (const mirror of [-1, 1]) {
      for (let offset = 0; offset < count; offset++) {
        let dot = 0;
        let cross = 0;
        for (let i = 0; i < count; i++) {
          const a = left[i]!;
          const b = right[(offset + direction * i + count) % count]!;
          dot += a.x * b.x + a.z * b.z * mirror;
          cross += a.x * b.z * mirror - a.z * b.x;
        }
        best = Math.max(best, Math.hypot(dot, cross) / count);
      }
    }
  }
  return Math.sqrt(Math.max(0, 2 - 2 * best));
}

/** Pin the lookahead strategy for the report without modifying the game solver. */
export function lookaheadPolicy(track: Track, margin: number): Policy {
  const envelope = envelopePolicy(track, margin);
  return (state: Readonly<SimulationState>, held) =>
    state.vertical?.airborne ? held : envelope(state, held);
}
