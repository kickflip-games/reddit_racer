import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createStreakStore,
  type StreakRedis,
} from '../../src/server/streak-store';

function setup() {
  const values = new Map<string, string>();
  let conflict = false,
    lose = false,
    discarded = 0,
    unwatched = 0;
  const client: StreakRedis = {
    get: async (key) => values.get(key),
    watch: async () => {
      const writes = new Map<string, string>();
      return {
        multi: async () => {},
        set: async (key, value) => {
          writes.set(key, value);
        },
        exec: async () => {
          if (conflict) throw new Error('WATCH conflict');
          for (const [key, value] of writes) values.set(key, value);
          if (lose) throw new Error('Lost reply');
          return Array.from(writes, () => 'OK');
        },
        discard: async () => {
          discarded++;
        },
        unwatch: async () => {
          unwatched++;
        },
      };
    },
  };
  return {
    store: createStreakStore(client),
    values,
    conflict: () => {
      conflict = true;
    },
    lose: () => {
      lose = true;
    },
    cleanup: () => ({ discarded, unwatched }),
  };
}
test('pinned SDK adapter watches summary, checks through client GET and commits all markers together', async () => {
  const h = setup();
  assert.equal(
    await h.store.compareAndSwap(
      'account',
      undefined,
      new Map([
        ['account', 'v1'],
        ['day', '1'],
      ])
    ),
    true
  );
  assert.equal(h.values.get('day'), '1');
  assert.equal(
    await h.store.compareAndSwap(
      'account',
      undefined,
      new Map([['account', 'v2']])
    ),
    false
  );
  assert.deepEqual(h.cleanup(), { discarded: 0, unwatched: 1 });
});
test('WATCH conflict and lost exec reply are unconfirmed, allowing marker read-back to reconcile', async () => {
  for (const mode of ['conflict', 'lose'] as const) {
    const h = setup();
    h[mode]();
    assert.equal(
      await h.store.compareAndSwap(
        'account',
        undefined,
        new Map([
          ['account', 'v1'],
          ['day', '1'],
        ])
      ),
      false
    );
    assert.equal(h.values.get('day'), mode === 'lose' ? '1' : undefined);
    assert.equal(h.cleanup().discarded, 1);
  }
});
