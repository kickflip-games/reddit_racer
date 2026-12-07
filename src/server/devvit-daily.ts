import { readDailyCourseCutoffs } from './devvit-course-rollout';
import { context, reddit, redis, type Post } from '@devvit/web/server';
import { createDailyChallengeService } from './core/daily-challenges';
import {
  generateDailyCourse,
  generateDailyCourseReserve,
} from './core/daily-course-recipe';

/** Capture trusted request context; never accept a post ID or date from the browser. */
export function createDevvitDailyService(createdPost?: Post) {
  let recipe: ReturnType<typeof readDailyCourseCutoffs> | undefined;
  const readRecipe = () => (recipe ??= readDailyCourseCutoffs());
  const trustedPostId = createdPost?.id ?? context.postId;
  return createDailyChallengeService({
    store: redis,
    now: Date.now,
    getPost: async (postId) => {
      if (!trustedPostId || postId !== trustedPostId)
        throw new Error('A trusted originating Reddit post is required.');
      const post = createdPost ?? (await reddit.getPostById(trustedPostId));
      return {
        id: post.id,
        subredditId: post.subredditId,
        createdAtMs: post.createdAt.getTime(),
      };
    },
    generate: async (seed, day) =>
      generateDailyCourse(seed, day, await readRecipe()),
    reserve: async (day) => generateDailyCourseReserve(day, await readRecipe()),
  });
}
