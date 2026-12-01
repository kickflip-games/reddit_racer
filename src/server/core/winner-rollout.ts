import type { DailyPublicationStore } from './daily-publication';
import { validateSubredditId } from '../../shared/daily-challenge';
export const WINNER_ROLLOUT_SETTING = 'dailyWinnerComments';
/** A moderator-controlled installation setting is separate from durable activation and comment receipts. */
export async function syncWinnerRolloutGate(deps: {
  subredditId: string;
  now: () => number;
  readEnabled: () => Promise<unknown>;
  store: DailyPublicationStore;
}): Promise<boolean> {
  validateSubredditId(deps.subredditId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const enabled = (await deps.readEnabled()) === true;
    const raw = await deps.store.read();
    let previous: { enabled: boolean; enabledAtMs: number } | undefined;
    if (raw !== undefined) {
      const value: unknown = JSON.parse(raw);
      if (
        !value ||
        typeof value !== 'object' ||
        Object.keys(value).length !== 4 ||
        !('schemaVersion' in value) ||
        value.schemaVersion !== 1 ||
        !('subredditId' in value) ||
        value.subredditId !== deps.subredditId ||
        !('enabled' in value) ||
        typeof value.enabled !== 'boolean' ||
        !('enabledAtMs' in value) ||
        typeof value.enabledAtMs !== 'number' ||
        !Number.isSafeInteger(value.enabledAtMs) ||
        value.enabledAtMs < 0
      )
        throw Error('Invalid winner rollout state');
      previous = { enabled: value.enabled, enabledAtMs: value.enabledAtMs };
    }
    if (previous?.enabled === enabled || (!enabled && !previous))
      return enabled;
    const now = deps.now();
    if (!Number.isSafeInteger(now) || now < 0)
      throw Error('Invalid activation clock');
    const next = JSON.stringify({
      schemaVersion: 1,
      enabled,
      subredditId: deps.subredditId,
      enabledAtMs: enabled ? now : (previous?.enabledAtMs ?? now),
    });
    if (await deps.store.compareAndSwap(raw, next)) return enabled;
  }
  throw Error('Winner activation could not be confirmed');
}
