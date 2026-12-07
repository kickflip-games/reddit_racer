import { telemetry } from '@devvit/analytics/server/reddit';
import { context, redis } from '@devvit/web/server';
import { createJourneyRouter } from './routes/journeys';
import { createDailyWinnerRouter } from './routes/daily-winner';
import { announceDailyWinner } from './devvit-daily-winner';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { menu } from './routes/menu';
import { triggers } from './routes/triggers';
import { createApiApp } from './app';
import { createDevvitRpcContext } from './devvit-context';
import { createDailySchedulerRouter } from './routes/daily-scheduler';
import { createDevvitDailyPublicationService } from './devvit-daily-publication';

const app = createApiApp(createDevvitRpcContext);
app.route(
  '/api/telemetry',
  createJourneyRouter({
    telemetry,
    context: () => ({
      subredditId: context.subredditId ?? '',
      postId: context.postId ?? '',
      ...(context.userId ? { userId: context.userId } : {}),
    }),
    store: {
      get: (key) => redis.get(key),
      claimStart: async (key, expiresAtMs) => {
        const result = await redis.set(key, '1', {
          nx: true,
          expiration: new Date(expiresAtMs),
        });
        if (result === 'OK') return true;
        if (result === '') return false;
        throw new Error('Journey admission unconfirmed');
      },
      bind: async (key, sessionId, expiresAtMs) => {
        await redis.set(key, sessionId, {
          nx: true,
          expiration: new Date(expiresAtMs),
        });
        if ((await redis.get(key)) !== sessionId)
          throw new Error('Journey binding unconfirmed');
      },
    },
    now: Date.now,
  })
);
const internal = new Hono();

internal.route('/scheduler', createDailyWinnerRouter(announceDailyWinner));
internal.route('/menu', menu);
internal.route('/triggers', triggers);
internal.route(
  '/scheduler',
  createDailySchedulerRouter({
    ensure: () => createDevvitDailyPublicationService().ensureToday(),
    reportResult: (result) =>
      console.info('DAILY_RACE_SCHEDULED', JSON.stringify(result)),
    reportError: () =>
      console.error('The scheduled daily race check could not complete.'),
  })
);

app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
