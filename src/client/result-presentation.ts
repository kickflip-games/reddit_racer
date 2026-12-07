import type { LeaderboardView } from '../shared/leaderboard';
import type { VerifiedRunResponse } from '../shared/ranked-race';

/** Display precision only. Scores, ordering and replay ticks are unchanged. */
export function formatResultTicks(ticks: number): string {
  return (ticks / 120).toFixed(3);
}
export type ResultPosition = {
  rank: string;
  label: string;
  kicker: string;
  delta: string;
};
/** A saved PB rank is never presented as the rank of a slower/unconfirmed lap. */
export function resultPosition(
  view: LeaderboardView,
  receipt: VerifiedRunResponse | undefined
): ResultPosition | null {
  const best = view.me;
  const outcome = view.outcome;
  if (
    !receipt ||
    !best?.isSelf ||
    !outcome ||
    view.status !== 'available' ||
    view.viewer !== 'signed-in' ||
    view.challengeId !== receipt.challengeId ||
    view.challengeHash !== receipt.challengeHash ||
    outcome.sessionId !== receipt.sessionId ||
    outcome.personalBestTicks !== best.finishTicks ||
    (outcome.isPersonalBest
      ? receipt.finishTicks !== best.finishTicks
      : receipt.finishTicks < best.finishTicks)
  )
    return null;
  const thisBest = receipt.finishTicks === best.finishTicks;
  const tied = [...view.top, ...view.nearby].some(
    (row) =>
      !row.isSelf &&
      row.rank === best.rank &&
      row.finishTicks === best.finishTicks
  );
  let delta = '';
  if (outcome.previousBestTicks !== null) {
    if (outcome.isPersonalBest)
      delta = `${formatResultTicks(outcome.previousBestTicks - receipt.finishTicks)}s faster`;
    else
      delta = thisBest
        ? 'Tied your best'
        : `+${formatResultTicks(receipt.finishTicks - best.finishTicks)}s from best`;
  }
  return {
    rank: `#${best.rank}`,
    label: thisBest ? (tied ? 'today · tied' : 'today') : 'best rank',
    kicker: outcome.isPersonalBest ? 'Personal best' : 'Lap complete',
    delta,
  };
}
