import { ghostRecordKey, readGhostRecord } from './ghost-record';
import { runReplay, validateReplay } from '../../shared/replay';
import {
  createRacingState,
  prepareRace,
  startRace,
  stepRace,
  raceInputTick,
} from '../../shared/race-rules';
import { sampleTrack } from '../../shared/track';
import {
  matchRankedGhost,
  MAX_RANKED_GHOST_POINTS,
  type GhostPoint,
  type RankedGhost,
} from '../../shared/ranked-ghost';
import type { DailyChallenge } from '../../shared/daily-challenge';
import {
  leaderboardKey,
  personalBestKey,
  boardRevisionKey,
  boundBest,
  parsePersonalBest,
  type CompetitionStore,
} from './competition';
/** Run only after authoritative validation; sample the same fixed simulation, never browser positions. */
export function traceVerifiedReplay(
  course: DailyChallenge,
  value: unknown
): RankedGhost {
  const replay = validateReplay(value);
  const result = runReplay(course.track, replay);
  let race =
    replay.schemaVersion === 2
      ? startRace(prepareRace(course.track))
      : createRacingState(course.track);
  const interval = Math.max(
    1,
    Math.ceil(result.finishTicks / (MAX_RANKED_GHOST_POINTS - 1))
  );
  const points: GhostPoint[] = [];
  let held = false,
    index = 0;
  const sample = () => {
    const s = race.simulation;
    const f = sampleTrack(course.track, course.track.startS + s.distance);
    const round = (n: number) => Math.round(n * 1000) / 1000;
    points.push([
      s.tick,
      round(f.x + f.nx * s.lateralOffset),
      round(s.vertical?.height ?? f.y ?? 0),
      round(f.z + f.nz * s.lateralOffset),
    ]);
  };
  sample();
  while (race.phase === 'countdown' || race.phase === 'racing') {
    const next = replay.transitions[index];
    if (next?.tick === raceInputTick(race)) {
      held = next.held;
      index++;
    }
    race = stepRace(course.track, race, held);
    if (
      race.simulation.tick > 0 &&
      (race.phase === 'finished' ||
        (race.phase === 'racing' && race.simulation.tick % interval === 0))
    )
      sample();
  }
  return matchRankedGhost(
    {
      schemaVersion: 1,
      day: course.day,
      challengeHash: course.challengeHash,
      trackHash: course.trackHash,
      simulationVersion: course.simulationVersion,
      handlingVersion: course.handlingVersion,
      ticks: result.finishTicks,
      points,
    },
    course
  );
}
/** Stable first sorted member, including ties. Never substitute #2 if #1 has no eligible data. */
export async function readLeaderGhost(
  course: DailyChallenge,
  store: CompetitionStore
): Promise<RankedGhost | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const revisionKey = boardRevisionKey(course.subredditId, course.day);
    const before = await store.get(revisionKey);
    const leaders = await store.rangeByRank(
      leaderboardKey(course.subredditId, course.day),
      0,
      0
    );
    const first = leaders[0];
    if (!first) return null;
    const raw = await store.get(
      personalBestKey(course.subredditId, course.day, first.member)
    );
    if (!raw) return null;
    const best = parsePersonalBest(raw);
    boundBest(best, {
      userId: first.member,
      subredditId: course.subredditId,
      challengeId: course.id,
      challengeHash: course.challengeHash,
    });
    if (best.receipt.response.finishTicks !== first.score)
      throw Error('Leader score mismatch');
    const ghost = readGhostRecord(
      await store.get(
        ghostRecordKey(
          personalBestKey(course.subredditId, course.day, first.member)
        )
      ),
      best.receipt
    );
    if (before !== (await store.get(revisionKey))) continue;
    return ghost;
  }
  throw Error('Leaderboard changed while loading ghost');
}
