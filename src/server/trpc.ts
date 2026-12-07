import type { DailyStreakView } from '../shared/daily-streak';
import { parseRankedGhost, type RankedGhost } from '../shared/ranked-ghost';
import {
  parseDailyStandingsQuery,
  type DailyStandingsQuery,
  type DailyStandingsView,
} from '../shared/daily-standings';
import { initTRPC, TRPCError } from '@trpc/server';
import {
  DailyChallengeError,
  type DailyChallengeView,
} from '../shared/daily-challenge';
import {
  parseRankedSubmission,
  RankedRaceError,
  type RankedSubmission,
  type StartRankedRaceResponse,
  type VerifiedRunResponse,
} from '../shared/ranked-race';
import {
  parseLeaderboardQuery,
  type LeaderboardQuery,
  type LeaderboardView,
} from '../shared/leaderboard';
import type { TodayRacePostView } from '../shared/today-race-post';

export type RpcContext = {
  dailyStreak?: () => Promise<DailyStreakView | null>;
  leaderGhost?: () => Promise<RankedGhost | null>;
  /** Optional for narrow API adapters/tests; production always injects it. Absence fails closed. */
  dailyStandings?: (input: DailyStandingsQuery) => Promise<DailyStandingsView>;
  getDailyChallenge: () => Promise<DailyChallengeView>;
  startRankedRace: () => Promise<StartRankedRaceResponse>;
  submitRun: (input: RankedSubmission) => Promise<VerifiedRunResponse>;
  getLeaderboard: (input: LeaderboardQuery) => Promise<LeaderboardView>;
  todayRacePost: () => Promise<TodayRacePostView>;
};

const t = initTRPC.context<RpcContext>().create({ isDev: false });

function noInput(value: unknown): undefined {
  if (value !== undefined)
    throw new Error('The originating post and account determine this request.');
  return undefined;
}

function publicRaceError(error: unknown): TRPCError {
  if (error instanceof RankedRaceError) {
    switch (error.kind) {
      case 'unauthenticated':
        return new TRPCError({ code: 'UNAUTHORIZED', message: error.message });
      case 'forbidden':
        return new TRPCError({ code: 'FORBIDDEN', message: error.message });
      case 'invalid':
        return new TRPCError({ code: 'BAD_REQUEST', message: error.message });
      case 'conflict':
        return new TRPCError({ code: 'CONFLICT', message: error.message });
      case 'rate-limited':
        return new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message: error.message,
        });
      case 'archive':
      case 'expired':
      case 'unsupported':
      case 'integrity':
        return new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: error.message,
        });
      case 'unavailable':
        return new TRPCError({
          code: 'SERVICE_UNAVAILABLE',
          message: 'Race verification is temporarily unavailable.',
        });
    }
  }
  if (
    error instanceof DailyChallengeError &&
    (error.kind === 'integrity' || error.kind === 'unsupported')
  )
    return new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'The stored race rules could not be verified.',
    });
  console.error('Ranked race request failed', error);
  return new TRPCError({
    code: 'SERVICE_UNAVAILABLE',
    message: 'Race verification is temporarily unavailable.',
  });
}

export const appRouter = t.router({
  dailyStreak: t.procedure.input(noInput).query(async ({ ctx }) => {
    try {
      return (await ctx.dailyStreak?.()) ?? null;
    } catch {
      throw new TRPCError({
        code: 'SERVICE_UNAVAILABLE',
        message: 'Streak temporarily unavailable.',
      });
    }
  }),
  leaderGhost: t.procedure.input(noInput).query(async ({ ctx }) => {
    try {
      if (!ctx.leaderGhost) return null;
      const ghost = await ctx.leaderGhost();
      return ghost === null ? null : parseRankedGhost(ghost);
    } catch (error) {
      throw publicRaceError(error);
    }
  }),
  dailyStandings: t.procedure
    .input(parseDailyStandingsQuery)
    .query(async ({ ctx, input }) => {
      try {
        if (!ctx.dailyStandings) throw new Error('Daily archive unavailable');
        return await ctx.dailyStandings(input);
      } catch (error) {
        throw publicRaceError(error);
      }
    }),
  todayRacePost: t.procedure.input(noInput).query(async ({ ctx }) => {
    try {
      return await ctx.todayRacePost();
    } catch (error) {
      if (
        error instanceof DailyChallengeError &&
        (error.kind === 'integrity' || error.kind === 'unsupported')
      )
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Today’s stored race post could not be verified.',
        });
      throw new TRPCError({
        code: 'SERVICE_UNAVAILABLE',
        message: 'Today’s race post is temporarily unavailable.',
      });
    }
  }),
  dailyChallenge: t.procedure.input(noInput).query(async ({ ctx }) => {
    try {
      return await ctx.getDailyChallenge();
    } catch (error) {
      if (
        error instanceof DailyChallengeError &&
        (error.kind === 'integrity' || error.kind === 'unsupported')
      ) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message:
            'This stored circuit cannot be played with the available race rules. Please try again later.',
        });
      }
      console.error('Daily challenge request failed', error);
      throw new TRPCError({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'The daily circuit is temporarily unavailable.',
      });
    }
  }),
  startRankedRace: t.procedure.input(noInput).mutation(async ({ ctx }) => {
    try {
      return await ctx.startRankedRace();
    } catch (error) {
      throw publicRaceError(error);
    }
  }),
  submitRun: t.procedure
    .input(parseRankedSubmission)
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.submitRun(input);
      } catch (error) {
        // Category only: never log account/session IDs, tokens, replay or raw errors.
        if (error instanceof RankedRaceError)
          console.warn('RANKED_SUBMISSION_REJECTED', error.kind);
        throw publicRaceError(error);
      }
    }),
  getLeaderboard: t.procedure
    .input(parseLeaderboardQuery)
    .query(async ({ ctx, input }) => {
      try {
        return await ctx.getLeaderboard(input);
      } catch (error) {
        throw publicRaceError(error);
      }
    }),
});

export type AppRouter = typeof appRouter;
