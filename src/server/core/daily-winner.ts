import { randomUUID } from 'node:crypto';
import {
  utcDay,
  utcDayWindow,
  validateSubredditId,
  RANKED_ROLLOVER_GRACE,
} from '../../shared/daily-challenge';
import { RESULTS_RETENTION_MS } from '../../shared/leaderboard';
import type { DailyStandingsView } from '../../shared/daily-standings';
import type { CompetitionStore } from './competition';
import type { TrustedRacePost } from './today-race-posts';
import { RACE_STORAGE_PREFIX } from '../../shared/race-storage';
export const WINNER_FIRST_OPPORTUNITY_MS = 5 * 60_000;
export function winnerGateKey(subredditId: string) {
  validateSubredditId(subredditId);
  return `${RACE_STORAGE_PREFIX}:winner-gate:${subredditId}`;
}
export function winnerJournalKey(subredditId: string, day: string) {
  validateSubredditId(subredditId);
  utcDayWindow(day);
  return `${RACE_STORAGE_PREFIX}:winner-comment:${subredditId}:${day}`;
}
type Journal = {
  schemaVersion: 1;
  day: string;
  postId: string;
  body: string;
  token: string;
  phase: 'submitting' | 'sent' | 'empty';
  commentId?: string;
};
export type WinnerDependencies = {
  subredditId: string;
  now(): number;
  store: Pick<CompetitionStore, 'get' | 'compareAndSwap'>;
  readPost(day: string): Promise<TrustedRacePost | undefined>;
  standings(day: string): Promise<DailyStandingsView>;
  submit(postId: string, body: string): Promise<string>;
  reconcile(postId: string, body: string): Promise<string | undefined>;
  newToken?: () => string;
};
export function winnerCopy(view: DailyStandingsView): string {
  const tied = view.rows.filter((r) => r.rank === 1);
  if (!tied.length) throw Error('No proven winner');
  if (
    tied.some(
      (row) =>
        !/^[A-Za-z0-9_-]{1,20}$/.test(row.username) ||
        row.finishTicks !== tied[0]?.finishTicks
    )
  )
    throw Error('Invalid winner identity');
  const names = tied.slice(0, 5).map((r) => `u/${r.username}`);
  const extra =
    tied.length > 5 || (tied.length === view.rows.length && view.hasMore);
  return `🏁 ${view.day} UTC ${tied.length > 1 || extra ? 'joint winners' : 'winner'}: ${names.join(', ')}${extra ? ' and the other joint winners' : ''} — ${(tied[0]!.finishTicks / 120).toFixed(3)}s. Nice lap${tied.length > 1 || extra ? 's' : ''}!`;
}
/** At most one external submit per journal. Uncertain HTTP delivery is reconciled, never blindly retried. */
export function createDailyWinnerService(deps: WinnerDependencies) {
  return async () => {
    const now = deps.now();
    const today = utcDayWindow(utcDay(now));
    const day = utcDay(today.startsAtMs - 1);
    const end = utcDayWindow(day).endsAtMs;
    if (
      now <
      end + Math.max(WINNER_FIRST_OPPORTUNITY_MS, RANKED_ROLLOVER_GRACE)
    )
      return { status: 'early' };
    const gateRaw = await deps.store.get(winnerGateKey(deps.subredditId));
    if (!gateRaw) return { status: 'disabled' };
    const gate: unknown = JSON.parse(gateRaw);
    if (
      !gate ||
      typeof gate !== 'object' ||
      Object.keys(gate).length !== 4 ||
      !('schemaVersion' in gate) ||
      gate.schemaVersion !== 1 ||
      !('enabled' in gate) ||
      typeof gate.enabled !== 'boolean' ||
      !('subredditId' in gate) ||
      gate.subredditId !== deps.subredditId ||
      !('enabledAtMs' in gate) ||
      typeof gate.enabledAtMs !== 'number' ||
      !Number.isSafeInteger(gate.enabledAtMs) ||
      gate.enabledAtMs < 0 ||
      gate.enabledAtMs > now
    )
      throw Error('Invalid winner gate');
    if (!gate.enabled) return { status: 'disabled' };
    if (day < utcDay(gate.enabledAtMs))
      return { status: 'not-enabled-for-day' };
    const key = winnerJournalKey(deps.subredditId, day);
    const raw = await deps.store.get(key);
    const save = async (expected: string | undefined, journal: Journal) =>
      deps.store.compareAndSwap({
        expected: [{ key, value: expected }],
        sets: [
          {
            key,
            value: JSON.stringify(journal),
            expiresAtMs: end + RESULTS_RETENTION_MS,
          },
        ],
        increments: [],
      });
    if (raw) {
      const j: unknown = JSON.parse(raw);
      if (
        !j ||
        typeof j !== 'object' ||
        !('schemaVersion' in j) ||
        j.schemaVersion !== 1 ||
        !('day' in j) ||
        j.day !== day ||
        !('postId' in j) ||
        typeof j.postId !== 'string' ||
        !('body' in j) ||
        typeof j.body !== 'string' ||
        !('token' in j) ||
        typeof j.token !== 'string' ||
        !('phase' in j) ||
        !['empty', 'sent', 'submitting'].includes(String(j.phase))
      )
        throw Error('Invalid winner journal');
      if (j.phase !== 'submitting') return { status: String(j.phase) };
      const id = await deps.reconcile(j.postId, j.body);
      if (!id) return { status: 'uncertain' };
      if (
        !(await save(raw, {
          schemaVersion: 1,
          day,
          postId: j.postId,
          body: j.body,
          token: j.token,
          phase: 'sent',
          commentId: id,
        }))
      )
        throw Error('Winner receipt unavailable');
      return { status: 'sent' };
    }
    const post = await deps.readPost(day);
    if (!post?.available) return { status: 'no-post' };
    if (
      post.subredditId !== deps.subredditId ||
      utcDay(post.createdAtMs) !== day ||
      !/^t3_[a-z0-9]+$/.test(post.id)
    )
      throw Error('Wrong race post');
    const view = await deps.standings(day);
    if (
      view.day !== day ||
      view.provisional ||
      !['empty', 'available'].includes(view.status)
    )
      throw Error('Winner standings unavailable');
    const body = view.status === 'empty' ? '' : winnerCopy(view);
    const journal: Journal = {
      schemaVersion: 1,
      day,
      postId: post.id,
      body,
      token: (deps.newToken ?? randomUUID)(),
      phase: body ? 'submitting' : 'empty',
    };
    // Freeze proof/copy and reserve once BEFORE the side effect. A lost CAS acknowledgement cannot grant a second worker permission.
    if (!(await save(undefined, journal))) return { status: 'busy' };
    if (!body) return { status: 'empty' };
    // Gate can be disabled while reads are in flight. Conservatively leave a non-posted uncertain journal.
    if ((await deps.store.get(winnerGateKey(deps.subredditId))) !== gateRaw)
      return { status: 'disabled' };
    if (utcDay(deps.now()) !== utcDay(now)) return { status: 'window-closed' };
    const commentId = await deps.submit(post.id, body);
    if (
      !(await save(JSON.stringify(journal), {
        ...journal,
        phase: 'sent',
        commentId,
      }))
    )
      throw Error('Winner receipt unavailable');
    return { status: 'sent' };
  };
}

export function findWinnerComment(
  comments: readonly {
    id: string;
    authorId: string | undefined;
    postId: string;
    parentId: string;
    body: string;
  }[],
  appId: string,
  postId: string,
  body: string
): string | undefined {
  return comments.find(
    (comment) =>
      comment.authorId === appId &&
      comment.postId === postId &&
      comment.parentId === postId &&
      comment.body === body
  )?.id;
}
