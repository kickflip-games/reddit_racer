import { redis } from '@devvit/web/server';
import type { StreakStore } from './core/daily-streaks';

type Transaction = {
  multi: () => Promise<void>;
  set: (key: string, value: string) => Promise<unknown>;
  exec: () => Promise<unknown>;
  discard: () => Promise<void>;
  unwatch: () => Promise<unknown>;
};
export type StreakRedis = {
  get: (key: string) => Promise<string | undefined>;
  watch: (...keys: string[]) => Promise<Transaction>;
};
/** SDK 0.15.4: transaction reads are builders; use client GET after WATCH. */
export function createStreakStore(client: StreakRedis = redis): StreakStore {
  return {
    get: (key) => client.get(key),
    async compareAndSwap(key, expected, writes) {
      if (!writes.has(key) || writes.size > 4)
        throw new Error('Invalid streak mutation');
      const tx = await client.watch(key);
      let queued = false,
        executed = false;
      try {
        if ((await client.get(key)) !== expected) return false;
        await tx.multi();
        queued = true;
        for (const [name, value] of writes) await tx.set(name, value);
        try {
          const result: unknown = await tx.exec();
          executed = true;
          return (
            Array.isArray(result) &&
            result.length === writes.size &&
            result.every((entry: unknown) => entry === 'OK')
          );
        } catch {
          return false;
        }
      } finally {
        if (!executed) {
          try {
            if (queued) await tx.discard();
            else await tx.unwatch();
          } catch {
            /* Expired/released WATCH is already clean. */
          }
        }
      }
    },
  };
}
