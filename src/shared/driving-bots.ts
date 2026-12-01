import { isVarietyCourseVersion } from './course-rhythm';
import { courseFamilyForSeed } from './course-families';
import {
  isPlaygroundCourseVersion,
  isHybridCourseVersion,
} from './experimental-course-version.ts';
import {
  createJumpFlights,
  observeJumpFlights,
  type JumpFlight,
} from './jump-flight';
import {
  FLIGHT_GRAVITY,
  handlingForTrack,
  runtimeForTrack,
} from './scored-runtime.ts';
import {
  abandonRace,
  createRacingState,
  stepCourseQualityRace,
  stepRace,
} from './race-rules.ts';
import { MAX_SIMULATION_TICKS, SIMULATION_HZ } from './simulation.ts';
import type { SimulationState } from './simulation.ts';
import { MAX_REPLAY_TRANSITIONS, replaySchemaForTrack } from './replay.ts';
import type { Replay, ReplayTransition } from './replay.ts';
import { sampleTrack } from './track.ts';
import type { Track } from './track.ts';

export const MAX_BRAKING_PEAKS = 8;
export const SEARCH_PASSES = 2;
export const RELEASE_WINDOW_WIDTHS: readonly number[] = [6, 10, 14, 18];
export const MAX_CONTROLLER_RUNS =
  2 + MAX_BRAKING_PEAKS * SEARCH_PASSES * RELEASE_WINDOW_WIDTHS.length;
export type BrakingPeak = { s: number; curvature: number };
export type AirborneEvent = {
  ticks: number;
  peakHeight: number;
  onRoad: boolean;
  crossesGap?: boolean;
};
export type BotRunSummary = {
  finished: boolean;
  finishTicks: number | null;
  seconds: number | null;
  elapsedTicks: number;
  offRoadTicks: number;
  recoveryTicks: number;
  recoveryCount: number;
  lifts: number;
  meaningfulLifts: number;
  jumpFlights?: JumpFlight[];
  airborneTicks?: number;
  landings?: number;
  maxAirHeight?: number;
  airborneCornerTicks?: number;
  airborneEvents?: AirborneEvent[];
  cleanSectorTicks?: (number | null)[];
};
export type BotRun = { summary: BotRunSummary; replay: Replay };
export type ControllerWork = { controllerRuns: number; simulatedTicks: number };
export type ImprovingSearch = {
  hold: BotRun;
  cautious: BotRun;
  fast: BotRun;
  peaks: BrakingPeak[];
  widths: number[];
  work: ControllerWork;
};

type Controller = (state: Readonly<SimulationState>, held: boolean) => boolean;

/** A release must persist for the configured sampled ticks to count as meaningful. */
export function countInputLifts(
  transitions: ReplayTransition[],
  endTick: number,
  minimumLiftTicks = 12
): { lifts: number; meaningfulLifts: number } {
  let lifts = 0,
    meaningfulLifts = 0;
  for (let index = 0; index < transitions.length; index++) {
    const transition = transitions[index];
    if (!transition || transition.held) continue;
    lifts++;
    const intervalEnd = transitions[index + 1]?.tick ?? endTick;
    if (intervalEnd - transition.tick >= minimumLiftTicks) meaningfulLifts++;
  }
  return { lifts, meaningfulLifts };
}

/** Keep quality-search outcomes stable under the original progress rules. */
function drive(
  track: Track,
  controller: Controller,
  minimumLiftTicks: number
): BotRun {
  let race = createRacingState(track);
  let held = false,
    offRoadTicks = 0,
    recoveryTicks = 0;
  let airborneTicks = 0,
    maxAirHeight = 0,
    airborneCornerTicks = 0;
  const airborneEvents: AirborneEvent[] | undefined = isPlaygroundCourseVersion(
    track.generatorVersion
  )
    ? []
    : undefined;
  const hybrid = isHybridCourseVersion(track.generatorVersion);
  const step = airborneEvents ? stepRace : stepCourseQualityRace;
  const cleanSectorTicks: (number | null)[] | undefined = airborneEvents
    ? []
    : undefined;
  const sectors = Math.ceil(track.totalLength / 25);
  let sectorStartTick = 0;
  let excludeThrough = -1;
  let flight: AirborneEvent | undefined;
  const transitions: ReplayTransition[] = [];
  const jumpFlights =
    isVarietyCourseVersion(track.generatorVersion) || hybrid
      ? createJumpFlights(track)
      : undefined;
  while (
    race.phase === 'racing' &&
    race.simulation.tick < MAX_SIMULATION_TICKS
  ) {
    const nextHeld = controller(race.simulation, held);
    if (nextHeld !== held) {
      if (transitions.length >= MAX_REPLAY_TRANSITIONS) {
        race = abandonRace(race, 'input-limit');
        break;
      }
      held = nextHeld;
      transitions.push({ tick: race.simulation.tick, held });
    }
    const previous = race.simulation;
    race = step(track, race, held);
    if (cleanSectorTicks) {
      const next = race.simulation;
      // Skip the crash sector and the next sector, where the hold driver
      // still pays the cost of accelerating from its recovery.
      if (next.recoveryCount > previous.recoveryCount)
        excludeThrough = cleanSectorTicks.length + 1;
      while (
        cleanSectorTicks.length < sectors &&
        next.distance >=
          ((cleanSectorTicks.length + 1) * track.totalLength) / sectors
      ) {
        cleanSectorTicks.push(
          cleanSectorTicks.length <= excludeThrough
            ? null
            : next.tick - sectorStartTick
        );
        sectorStartTick = next.tick;
      }
    }
    if (jumpFlights)
      observeJumpFlights(track, jumpFlights, previous, race.simulation);
    if (race.simulation.vertical?.airborne) {
      airborneTicks++;
      const frame = sampleTrack(track, race.simulation.distance);
      const height = race.simulation.vertical.height - (frame.y ?? 0);
      maxAirHeight = Math.max(maxAirHeight, height);
      if (Math.abs(frame.curvature) > 0.015) airborneCornerTicks++;
      if (airborneEvents) {
        flight ??= { ticks: 0, peakHeight: 0, onRoad: !previous.offRoad };
        if (
          hybrid &&
          !flight.crossesGap &&
          track.jumps?.some(
            (gap) =>
              previous.distance < gap.landing &&
              race.simulation.distance >= gap.takeoff
          )
        )
          flight.crossesGap = true;
        flight.ticks++;
        flight.peakHeight = Math.max(flight.peakHeight, height);
        flight.onRoad &&=
          !race.simulation.offRoad && !race.simulation.recovering;
      }
    } else if (flight && airborneEvents) {
      flight.onRoad &&=
        !race.simulation.offRoad &&
        !race.simulation.recovering &&
        (race.simulation.vertical?.landings ?? 0) >
          (previous.vertical?.landings ?? 0);
      airborneEvents.push(flight);
      flight = undefined;
    }
    if (race.simulation.offRoad) offRoadTicks++;
    if (previous.recovering || race.simulation.recovering) recoveryTicks++;
  }
  const finished = race.phase === 'finished';
  const { lifts, meaningfulLifts } = countInputLifts(
    transitions,
    race.simulation.tick,
    minimumLiftTicks
  );
  return {
    summary: {
      finished,
      finishTicks: finished ? race.simulation.finishedTick : null,
      seconds: finished ? race.simulation.tick / SIMULATION_HZ : null,
      elapsedTicks: race.simulation.tick,
      offRoadTicks,
      recoveryTicks,
      recoveryCount: race.simulation.recoveryCount,
      lifts,
      meaningfulLifts,
      ...(jumpFlights ? { jumpFlights } : {}),
      ...(airborneEvents ? { airborneEvents } : {}),
      ...(cleanSectorTicks ? { cleanSectorTicks } : {}),
      ...(track.schemaVersion === 2
        ? {
            airborneTicks,
            landings: race.simulation.vertical?.landings ?? 0,
            maxAirHeight: Math.round(maxAirHeight * 1000) / 1000,
            airborneCornerTicks,
          }
        : {}),
    },
    replay: {
      schemaVersion: replaySchemaForTrack(track),
      simulationVersion: runtimeForTrack(track).simulationVersion,
      handlingVersion: runtimeForTrack(track).handlingVersion,
      transitions,
      endTick: race.simulation.tick,
    },
  };
}

export function holdBot(track: Track, minimumLiftTicks = 12): BotRun {
  return drive(track, () => true, minimumLiftTicks);
}
export function cautiousBot(track: Track, minimumLiftTicks = 12): BotRun {
  return drive(
    track,
    (state, held) => {
      const lookAhead = Math.max(6, state.speed * 0.7);
      let curvature = 0.003;
      for (const fraction of [0, 0.25, 0.5, 0.75, 1])
        curvature = Math.max(
          curvature,
          Math.abs(
            sampleTrack(track, state.distance + lookAhead * fraction).curvature
          )
        );
      const targetSpeed = Math.sqrt(
        (handlingForTrack(track).lateralGrip * 0.75) / curvature
      );
      return held
        ? state.speed < targetSpeed + 0.25
        : state.speed < targetSpeed - 0.25;
    },
    minimumLiftTicks
  );
}

export function brakingPeaks(track: Track): BrakingPeak[] {
  const ranked = track.samples
    .map((sample, index) => ({
      s: sample.s,
      curvature: Math.abs(sample.curvature),
      index,
    }))
    .filter(
      (point) =>
        point.curvature >
        (isVarietyCourseVersion(track.generatorVersion)
          ? 0.012
          : track.schemaVersion === 2
            ? 0.018
            : 0.03)
    )
    .sort((a, b) => b.curvature - a.curvature || a.index - b.index);
  const peaks: BrakingPeak[] = [];
  for (const point of ranked) {
    if (peaks.length >= MAX_BRAKING_PEAKS) break;
    if (
      peaks.every(
        (peak) =>
          Math.min(
            Math.abs(peak.s - point.s),
            track.totalLength - Math.abs(peak.s - point.s)
          ) >
          (isVarietyCourseVersion(track.generatorVersion)
            ? courseFamilyForSeed(track.seed) === 'sweeping'
              ? 75
              : 45
            : 28)
      )
    )
      peaks.push({ s: point.s, curvature: point.curvature });
  }
  return peaks.sort((a, b) => a.s - b.s);
}
function windowBot(
  track: Track,
  peaks: BrakingPeak[],
  widths: number[],
  minimumLiftTicks: number
): BotRun {
  const crossover =
    isVarietyCourseVersion(track.generatorVersion) &&
    courseFamilyForSeed(track.seed) === 'crossover';
  const completed = new Set<number>();
  return drive(
    track,
    (state, previousHeld) => {
      let held = true;
      for (let index = 0; index < peaks.length; index++) {
        const peak = peaks[index],
          width = widths[index];
        if (
          !peak ||
          width === undefined ||
          width <= 0 ||
          completed.has(index) ||
          state.distance < peak.s - width ||
          state.distance > peak.s + (crossover ? 10 : 2)
        )
          continue;
        if (crossover) {
          // A climbing bend needs speed held through its exit: immediately
          // reaccelerating at the apex can throw a car off the raised deck.
          // This is a real input tape using the unchanged authoritative physics.
          let curvature = peak.curvature;
          for (const ahead of [0, 5, 10])
            curvature = Math.max(
              curvature,
              Math.abs(sampleTrack(track, state.distance + ahead).curvature)
            );
          const target = Math.sqrt(
            (handlingForTrack(track).lateralGrip * 0.9) / curvature
          );
          if (state.speed > target + (previousHeld ? 0.25 : -0.25))
            held = false;
          continue;
        }
        if (
          state.speed <=
          Math.sqrt(
            (handlingForTrack(track).lateralGrip * 0.9) / peak.curvature
          )
        )
          completed.add(index);
        else held = false;
      }
      return held;
    },
    minimumLiftTicks
  );
}

/** Bounded coordinate improvement over short release windows; not a global optimum. */
/** New layouts search for a clean lap before optimising time; old solver stays pinned. */
function cleanerV6Run(run: BotRun): number {
  const s = run.summary;
  return (
    s.recoveryTicks +
    s.recoveryCount * 120 +
    (s.airborneCornerTicks ?? 0) +
    Math.max(0, s.offRoadTicks - (s.finishTicks ?? 0) * 0.15)
  );
}
export function searchDrivingInputs(
  track: Track,
  minimumLiftTicks = 12
): ImprovingSearch {
  const peaks = brakingPeaks(track);
  // Start the crossover search with all approaches braked. One-window-at-a-time
  // improvement from full throttle can otherwise get stuck between two falls.
  const widths: number[] = peaks.map(() =>
    courseFamilyForSeed(track.seed) === 'crossover' &&
    isVarietyCourseVersion(track.generatorVersion)
      ? 30
      : 0
  );
  const hold = holdBot(track, minimumLiftTicks),
    cautious = cautiousBot(track, minimumLiftTicks);
  const work = {
    controllerRuns: 2,
    simulatedTicks: hold.summary.elapsedTicks + cautious.summary.elapsedTicks,
  };
  let fast = hold;
  for (let pass = 0; pass < SEARCH_PASSES; pass++) {
    for (let index = 0; index < peaks.length; index++) {
      let selected = widths[index] ?? 0;
      for (const width of track.schemaVersion === 2
        ? [14, 22, 30, 38]
        : RELEASE_WINDOW_WIDTHS) {
        const trialWidths = [...widths];
        trialWidths[index] = width;
        const trial = windowBot(track, peaks, trialWidths, minimumLiftTicks);
        work.controllerRuns++;
        work.simulatedTicks += trial.summary.elapsedTicks;
        if (
          trial.summary.finishTicks !== null &&
          (fast.summary.finishTicks === null ||
            (isVarietyCourseVersion(track.generatorVersion) &&
              cleanerV6Run(trial) < cleanerV6Run(fast)) ||
            ((!isVarietyCourseVersion(track.generatorVersion) ||
              cleanerV6Run(trial) === cleanerV6Run(fast)) &&
              trial.summary.finishTicks < fast.summary.finishTicks))
        ) {
          fast = trial;
          selected = width;
        }
      }
      widths[index] = selected;
    }
  }
  return { hold, cautious, fast, peaks, widths, work };
}

/** A speed envelope propagated backwards using the one-button brake's deceleration. */
function envelopeController(
  track: Track,
  lateralAcceleration: number,
  speedMargin: number,
  minimumLiftTicks: number
): Controller {
  const { samples, totalLength } = track;
  const maximumSpeed = handlingForTrack(track).maximumSpeed;
  const maximum = maximumSpeed ** 2;
  const targetSquared = samples.map((point) =>
    Math.min(
      maximum,
      lateralAcceleration / Math.max(0.001, Math.abs(point.curvature))
    )
  );
  for (let index = samples.length - 1; index >= 0; index--) {
    const end = samples[index + 1]?.s ?? totalLength;
    const braking = 15 + FLIGHT_GRAVITY * (samples[index]!.grade ?? 0);
    targetSquared[index] = Math.min(
      targetSquared[index]!,
      (targetSquared[index + 1] ?? maximum) +
        2 * braking * (end - samples[index]!.s)
    );
  }
  let index = 0;
  let releasedAt = -minimumLiftTicks;
  return (state, held) => {
    if (state.vertical?.airborne) return held;
    // Sample slightly ahead to account for input delay and changing lateral load.
    const distance = Math.min(totalLength, state.distance + state.speed * 0.12);
    while (samples[index + 1] && samples[index + 1]!.s <= distance) index++;
    const end = samples[index + 1]?.s ?? totalLength;
    const weight = (distance - samples[index]!.s) / (end - samples[index]!.s);
    const current = targetSquared[index]!;
    const next = targetSquared[index + 1] ?? maximum;
    const target = Math.sqrt(current + (next - current) * weight);
    if (target >= maximumSpeed - 0.05) return true;
    if (held && state.speed > target + 0.45) {
      releasedAt = state.tick;
      return false;
    }
    return (
      held ||
      (state.tick >= releasedAt + minimumLiftTicks &&
        state.speed < target - speedMargin)
    );
  };
}

/** Playground candidates must work for both a reactive and an anticipatory driver. */
export function searchExperimentalDrivingInputs(
  track: Track,
  minimumLiftTicks: number,
  acceptsFast: (run: BotRun, hold: BotRunSummary) => boolean
): ImprovingSearch {
  const hold = holdBot(track, minimumLiftTicks);
  const cautious = cautiousBot(track, minimumLiftTicks);
  const work = {
    controllerRuns: 2,
    simulatedTicks: hold.summary.elapsedTicks + cautious.summary.elapsedTicks,
  };
  let fast = cautious;
  let fastAccepted = acceptsFast(fast, hold.summary);
  for (const lateralAcceleration of [13.5, 17, 20, 23, 26, 29]) {
    for (const speedMargin of [4, 6.5, 8]) {
      const trial = drive(
        track,
        envelopeController(
          track,
          lateralAcceleration,
          speedMargin,
          minimumLiftTicks
        ),
        minimumLiftTicks
      );
      work.controllerRuns++;
      work.simulatedTicks += trial.summary.elapsedTicks;
      const accepted = acceptsFast(trial, hold.summary);
      if (
        (accepted && !fastAccepted) ||
        (accepted === fastAccepted &&
          trial.summary.finishTicks !== null &&
          (fast.summary.finishTicks === null ||
            trial.summary.finishTicks < fast.summary.finishTicks))
      ) {
        fast = trial;
        fastAccepted = accepted;
      }
    }
  }
  return { hold, cautious, fast, peaks: [], widths: [], work };
}
