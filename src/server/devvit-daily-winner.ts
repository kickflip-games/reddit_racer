import {
  syncWinnerRolloutGate,
  WINNER_ROLLOUT_SETTING,
} from './core/winner-rollout';
import { createRedisJournalStore } from './daily-publication-store';
import { context, reddit, settings } from '@devvit/web/server';
import {
  createDailyWinnerService,
  findWinnerComment,
  winnerGateKey,
} from './core/daily-winner';
import { createCompetitionStore } from './competition-store';
import { createDevvitDailyService } from './devvit-daily';
import { createDevvitTodayRacePostsService } from './devvit-today-race-posts';
import { createDailyStandingsService } from './core/daily-standings';
import { requirePublicationScope } from './devvit-daily-publication';
import { isRacePostId } from '../shared/today-race-post';
/** The per-installation moderator flag is off by default; activation never backfills earlier UTC days. */
export async function announceDailyWinner() {
  const scope = await requirePublicationScope({
    appSlug: context.appSlug,
    subredditId: context.subredditId,
    subredditName: context.subredditName,
    getSubreddit: (id) => reddit.getSubredditById(id),
  });
  const gateKey = winnerGateKey(scope.subredditId);
  const readEnabled = () => settings.get(WINNER_ROLLOUT_SETTING);
  if (
    !(await syncWinnerRolloutGate({
      subredditId: scope.subredditId,
      now: Date.now,
      readEnabled,
      store: createRedisJournalStore(gateKey),
    }))
  )
    return { status: 'disabled' };
  const daily = createDevvitDailyService();
  const posts = createDevvitTodayRacePostsService(daily);
  const store = createCompetitionStore();
  const standings = createDailyStandingsService({
    context: { subredditId: scope.subredditId },
    daily,
    store,
    now: Date.now,
    readPost: posts.readRegisteredPost,
  });
  return createDailyWinnerService({
    subredditId: scope.subredditId,
    store: {
      ...store,
      get: async (key) =>
        key === gateKey && (await readEnabled()) !== true
          ? undefined
          : store.get(key),
    },
    now: Date.now,
    readPost: (day) =>
      posts.readRegisteredPost({ subredditId: scope.subredditId, day }),
    standings: (day) => standings({ day }),
    submit: async (postId, body) => {
      if (!isRacePostId(postId)) throw Error('Invalid race post');
      return (
        await reddit.submitComment({ id: postId, text: body, runAs: 'APP' })
      ).id;
    },
    reconcile: async (postId, body) => {
      if (!isRacePostId(postId)) throw Error('Invalid race post');
      const app = await reddit.getAppUser();
      if (!app) throw Error('App identity unavailable');
      // Bounded app-authored scan. A miss remains uncertain, never permission to repost.
      const comments = await app
        .getComments({ limit: 100, sort: 'new' })
        .get(100);
      return findWinnerComment(comments, app.id, postId, body);
    },
  })();
}
