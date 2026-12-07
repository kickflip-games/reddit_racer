import { createRacingState, stepRace, type RaceState } from './race-rules';
import type { Replay } from './replay';
import type { Track } from './track';

export type CornerEvidence = {
  apex: number;
  earlyTicks: number;
  lateTicks: number | null;
  earlyPenalty: number;
  latePenalty: number;
  lateMissed: boolean;
};
const DELAY = 30;
const MAX_WINDOWS = 12;
const MAX_SECTOR_TICKS = 480;

function finishSector(
  track: Track,
  initial: RaceState,
  exit: number,
  controls: (ticksSinceStart: number) => boolean
) {
  let race = initial;
  let ticks = 0,
    missed = false,
    airborne = false;
  const initialPenalty = initial.simulation.cornerPenaltyTicks ?? 0;
  while (
    race.phase === 'racing' &&
    race.simulation.distance < exit &&
    ticks < MAX_SECTOR_TICKS
  ) {
    race = stepRace(track, race, controls(ticks++));
    const curr = race.simulation;
    if (
      curr.offRoad ||
      curr.recovering ||
      curr.recoveryCount > initial.simulation.recoveryCount
    ) {
      missed = true;
      break;
    }
    if (curr.vertical?.airborne) {
      airborne = true;
      break;
    }
  }
  const finished = !missed && !airborne && race.simulation.distance >= exit;
  return {
    ticks: finished ? ticks : null,
    penalty: (race.simulation.cornerPenaltyTicks ?? 0) - initialPenalty,
    missed,
    airborne,
  };
}

/** From exactly the same approach state, delay one measured lift while keeping
 * its length unchanged. Compare time and traction to the same physical exit.
 * Do not require a no-brake driver to reach this point or complete the lap. */
export function compareCornerBraking(
  track: Track,
  replay: Replay
): CornerEvidence[] {
  const applied = replay.transitions.filter(({ tick }) => tick >= 0);
  const evidence: CornerEvidence[] = [];
  let race = createRacingState(track);
  let held = false,
    transition = 0,
    considered = 0;
  while (
    race.phase === 'racing' &&
    race.simulation.tick < replay.endTick &&
    considered < MAX_WINDOWS
  ) {
    const t = applied[transition];
    if (t && t.tick === race.simulation.tick) {
      const next = applied[transition + 1];
      const after = applied[transition + 2];
      if (
        held &&
        !t.held &&
        next?.held &&
        next.tick - t.tick >= 12 &&
        (!after || after.tick - next.tick >= DELAY + 12) &&
        !race.simulation.offRoad &&
        !race.simulation.recovering &&
        !race.simulation.vertical?.airborne
      ) {
        const from = race.simulation.distance;
        const crest = track.samples
          .filter(
            ({ s, curvature }) =>
              s >= from + 5 && s <= from + 70 && Math.abs(curvature) >= 0.017
          )
          .reduce<(typeof track.samples)[number] | undefined>(
            (a, b) =>
              !a || Math.abs(b.curvature) > Math.abs(a.curvature) ? b : a,
            undefined
          );
        if (
          crest &&
          evidence.every(({ apex }) => Math.abs(crest.s - apex) >= 26)
        ) {
          const exit = crest.s + 17;
          const protectedJump = track.jumps?.some(
            (j) => j.rampStart - 6 < exit && j.rampEnd + 12 > from
          );
          if (!protectedJump && exit < track.totalLength - 5) {
            considered++;
            const duration = next.tick - t.tick;
            const early = finishSector(
              track,
              race,
              exit,
              (dt) => dt >= duration
            );
            const late = finishSector(
              track,
              race,
              exit,
              (dt) => dt < DELAY || dt >= DELAY + duration
            );
            if (
              early.ticks !== null &&
              !late.airborne &&
              (late.missed ||
                (late.ticks !== null &&
                  (late.ticks - early.ticks >= 4 ||
                    late.penalty - early.penalty >= 12)))
            )
              evidence.push({
                apex: crest.s,
                earlyTicks: early.ticks,
                lateTicks: late.ticks,
                earlyPenalty: early.penalty,
                latePenalty: late.penalty,
                lateMissed: late.missed,
              });
          }
        }
      }
      transition++;
      held = t.held;
    }
    race = stepRace(track, race, held);
  }
  return evidence;
}
