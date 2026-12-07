import {
  utcDayWindow,
  validateSubredditId,
} from '../../shared/daily-challenge';
import type { DailyStreakView } from '../../shared/daily-streak';
import {
  parseVerificationReceipt,
  type VerificationReceiptRecord,
} from './ranked-races';

const DAY_MS = 86_400_000;
export type StreakStore = {
  get: (key: string) => Promise<string | undefined>;
  compareAndSwap: (
    key: string,
    expected: string | undefined,
    writes: Map<string, string>
  ) => Promise<boolean>;
};
type Summary = {
  schemaVersion: 1;
  revision: number;
  latest: number;
  current: number;
  longest: number;
};
function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}
function parse(raw: string | undefined): Summary | undefined {
  if (raw === undefined) return undefined;
  const value: unknown = JSON.parse(raw);
  if (
    typeof value !== 'object' ||
    value === null ||
    !('schemaVersion' in value) ||
    value.schemaVersion !== 1 ||
    !('revision' in value) ||
    !count(value.revision) ||
    !('latest' in value) ||
    !count(value.latest) ||
    !('current' in value) ||
    !count(value.current) ||
    !('longest' in value) ||
    !count(value.longest) ||
    value.longest < value.current
  )
    throw new Error('Invalid stored streak');
  return {
    schemaVersion: 1,
    revision: value.revision,
    latest: value.latest,
    current: value.current,
    longest: value.longest,
  };
}
function length(raw: string | undefined): number {
  if (raw === undefined) return 0;
  const value = Number(raw);
  if (!count(value) || String(value) !== raw)
    throw new Error('Invalid completion boundary');
  return value;
}

/**
 * Each date is both a completion marker and (at a run's edges) its length.
 * Inserting a date joins the neighboring runs in O(1) reads/writes. WATCH on
 * the account summary serializes all devices and dates, including late finishes.
 * Markers and summary commit together and never expire; no leaderboard keys change.
 */
export function createDailyStreakService(deps: {
  store: StreakStore;
  subredditId: string;
  userId?: string;
  now: () => number;
}) {
  function prefix(): string {
    validateSubredditId(deps.subredditId);
    if (!deps.userId || !/^t2_[a-z0-9]{1,37}$/.test(deps.userId))
      throw new Error('Authenticated account required');
    return `racer:daily-streak:v1:${deps.subredditId}:${deps.userId}`;
  }
  function view(summary: Summary | undefined): DailyStreakView {
    const now = deps.now();
    const today = Math.floor(now / DAY_MS);
    if (!Number.isSafeInteger(today) || today < 1)
      throw new Error('Invalid server clock');
    return {
      current:
        summary && summary.latest >= today - 1 && summary.latest <= today
          ? summary.current
          : 0,
      longest: summary?.longest ?? 0,
      lastCompletionDay: summary
        ? new Date(summary.latest * DAY_MS).toISOString().slice(0, 10)
        : null,
      serverNowMs: now,
    };
  }
  async function read(): Promise<DailyStreakView | null> {
    if (!deps.userId) return null;
    return view(parse(await deps.store.get(prefix())));
  }
  async function award(
    input: VerificationReceiptRecord
  ): Promise<DailyStreakView> {
    const receipt = parseVerificationReceipt(input),
      { session } = receipt;
    const key = prefix();
    if (
      session.userId !== deps.userId ||
      session.subredditId !== deps.subredditId
    )
      throw new Error('Receipt belongs to another account');
    const day = utcDayWindow(session.day).startsAtMs / DAY_MS;
    const marker = (index: number) => `${key}:day:${index}`;
    for (let attempt = 0; attempt < 8; attempt++) {
      const raw = await deps.store.get(key),
        summary = parse(raw);
      if (length(await deps.store.get(marker(day)))) {
        const committed = parse(await deps.store.get(key));
        if (!committed) throw new Error('Completion without streak summary');
        return view(committed);
      }
      const [leftRaw, rightRaw] = await Promise.all([
        deps.store.get(marker(day - 1)),
        deps.store.get(marker(day + 1)),
      ]);
      const left = length(leftRaw),
        right = length(rightRaw),
        merged = left + 1 + right;
      const latest = Math.max(day + right, summary?.latest ?? day);
      const next: Summary = {
        schemaVersion: 1,
        revision: (summary?.revision ?? 0) + 1,
        latest,
        current: latest === day + right ? merged : (summary?.current ?? merged),
        longest: Math.max(merged, summary?.longest ?? 0),
      };
      const writes = new Map([
        [key, JSON.stringify(next)],
        [marker(day), String(merged)],
        [marker(day - left), String(merged)],
        [marker(day + right), String(merged)],
      ]);
      if (await deps.store.compareAndSwap(key, raw, writes)) return view(next);
      // A conflict or lost response is reconciled by the committed date marker.
    }
    throw new Error('Streak storage is busy; retry the verified submission');
  }
  return { read, award };
}
