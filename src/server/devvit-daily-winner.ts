import { context, reddit } from '@devvit/web/server';
import {
  createDailyWinnerService,
  findWinnerComment,
} from './core/daily-winner';
import { createCompetitionStore } from './competition-store';
import { createDevvitDailyService } from './devvit-daily';
import { createDevvitTodayRacePostsService } from './devvit-today-race-posts';
import { createDailyStandingsService } from './core/daily-standings';
import { requirePublicationScope } from './devvit-daily-publication';
import { isRacePostId } from '../shared/today-race-post';
/** No enablement writes here: Redis gate is absent/off until separately approved for this exact community. */
export async function announceDailyWinner() {
  const scope = await requirePublicationScope({
    appSlug: context.appSlug,
    subredditId: context.subredditId,
    subredditName: context.subredditName,
    getSubreddit: (id) => reddit.getSubredditById(id),
  });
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
    store,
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
