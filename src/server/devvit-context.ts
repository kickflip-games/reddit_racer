import { createDailyStreakService } from './core/daily-streaks';
import { createStreakStore } from './streak-store';
import { readLeaderGhost } from './core/ranked-ghost';
import { createDailyStandingsService } from './core/daily-standings';
import { createCompetitionStore } from './competition-store';
import { context } from '@devvit/web/server';
import { createDevvitDailyService } from './devvit-daily';
import { createDevvitCompetitionService } from './devvit-competition';
import { createDevvitRankedService } from './devvit-ranked';
import { createDevvitTodayRacePostsService } from './devvit-today-race-posts';
import type { RpcContext } from './trpc';

export function createDevvitRpcContext(): RpcContext {
  const { subredditId, postId, userId } = context;
  const daily = createDevvitDailyService();
  const competition = createDevvitCompetitionService(daily);
  const ranked = createDevvitRankedService(daily, competition.commitVerified);
  const todayPosts = createDevvitTodayRacePostsService(daily);
  const dailyStandings = createDailyStandingsService({
    context: { subredditId: subredditId ?? '', ...(userId ? { userId } : {}) },
    daily,
    store: createCompetitionStore(),
    now: Date.now,
    readPost: todayPosts.readRegisteredPost,
  });
  return {
    dailyStreak: () =>
      createDailyStreakService({
        store: createStreakStore(),
        subredditId: subredditId ?? '',
        ...(userId ? { userId } : {}),
        now: Date.now,
      }).read(),
    leaderGhost: async () => {
      if (!subredditId || !postId) return null;
      const view = await daily.getForPost({ subredditId, postId });
      if (!view.isCurrent) return null;
      return readLeaderGhost(view.challenge, createCompetitionStore());
    },
    dailyStandings,
    getDailyChallenge: async () => {
      if (!subredditId || !postId)
        throw new Error('This request needs an installed subreddit and post.');
      const input = { subredditId, postId };
      const view = await daily.getForPost(input);
      if (view.isCurrent) {
        try {
          // Narrow legacy backfill: this already bound current app post only.
          await todayPosts.registerCreatedPost(input);
        } catch {
          console.warn(
            'The daily course loaded, but its optional today post link could not be registered.'
          );
        }
      }
      return view;
    },
    startRankedRace: () => ranked.start(),
    submitRun: (input) => ranked.submit(input),
    getLeaderboard: (input) => competition.getLeaderboard(input),
    todayRacePost: () => {
      if (!subredditId || !postId)
        throw new Error('This request needs an installed subreddit and post.');
      return todayPosts.getTodayPost({ subredditId });
    },
  };
}
