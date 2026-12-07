import { cautiousBot } from './driving-bots';
import type { LeaderboardRow } from './leaderboard';
import { runReplay } from './replay';
import type { Track } from './track';

/** Offline simulation only: does not create an identity, session or score. */
export function paceCarFinishTicks(track: Track): number | null {
  try {
    const run = cautiousBot(track);
    if (!run.summary.finished || run.summary.recoveryCount > 0) return null;
    const result = runReplay(track, run.replay);
    return result.finishTicks === run.summary.finishTicks
      ? result.finishTicks
      : null;
  } catch {
    return null;
  }
}

/** A comparison against the ordered visible scores, not a leaderboard rank. */
export function paceCarTimePosition(
  finishTicks: number,
  top: readonly LeaderboardRow[]
): number | null {
  const next = top.find((row) => row.finishTicks >= finishTicks);
  // Rank at the next time equals one plus the number of strictly faster players.
  if (next) return next.rank;
  // The server returns only the first twenty rows. If the window is full,
  // there can be more faster times outside it; don't infer an exact position.
  return top.length < 20 ? top.length + 1 : null;
}
