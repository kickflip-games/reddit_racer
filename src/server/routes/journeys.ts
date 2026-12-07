import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { TelemetryClient } from '@devvit/analytics/server/reddit';
import type { RankedContext, RankedSessionRecord } from '../core/ranked-races';
import {
  parseRankedSession,
  parseVerificationReceipt,
  receiptKey,
  sessionKey,
  RECEIPT_RETENTION_MS,
} from '../core/ranked-races';
import { isRankedSessionId } from '../../shared/ranked-race';

export type JourneyStore = {
  get: (key: string) => Promise<string | undefined>;
  claimStart: (key: string, expiresAtMs: number) => Promise<boolean>;
  bind: (key: string, sessionId: string, expiresAtMs: number) => Promise<void>;
};
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function journeyId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

/** Hono adapter over the public server SDK; successful progress/end use its native response headers. */
export function createJourneyRouter(deps: {
  telemetry: Pick<
    TelemetryClient,
    'appReady' | 'startJourney' | 'journeyProgress' | 'endJourney'
  >;
  context: () => RankedContext;
  store: JourneyStore;
  now: () => number;
}) {
  const app = new Hono();
  const reported = new Set<string>();
  app.use('*', bodyLimit({ maxSize: 1024 }));
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  app.post('/journey/:event', async (c) => {
    try {
      const event = c.req.param('event');
      const body: unknown = await c.req.json();
      if (!object(body))
        return c.json({ error: 'Invalid telemetry payload' }, 400);
      const report = <T extends { receipt: { status: string } }>(
        response: T
      ): T => {
        if (
          response.receipt.status !== 'JOURNEY_RECEIPT_VALID' &&
          !reported.has(response.receipt.status)
        ) {
          reported.add(response.receipt.status);
          console.warn('DAILY_JOURNEY_RECEIPT', response.receipt.status);
        }
        return response;
      };
      if (event === 'app-ready')
        return c.json(report(await deps.telemetry.appReady()));
      const actor = deps.context();
      if (
        !actor.userId ||
        !/^t2_[a-z0-9]{1,37}$/.test(actor.userId) ||
        !isRankedSessionId(body.sessionId)
      )
        return c.json({ error: 'Authenticated daily attempt required' }, 403);
      const sessionRaw = await deps.store.get(
        sessionKey(actor.subredditId, body.sessionId)
      );
      if (!sessionRaw)
        return c.json({ error: 'Daily attempt unavailable' }, 409);
      const session = parseRankedSession(sessionRaw);
      const owned = (value: RankedSessionRecord) =>
        value.userId === actor.userId &&
        value.subredditId === actor.subredditId &&
        value.postId === actor.postId &&
        value.sessionId === body.sessionId;
      if (!owned(session))
        return c.json({ error: 'Daily attempt scope mismatch' }, 403);
      const bindingKey = (id: string) =>
        `racer:daily-journey:v1:${actor.subredditId}:${actor.userId}:${id}`;
      if (event === 'start') {
        if (deps.now() >= session.expiresAtMs)
          return c.json({ error: 'Daily attempt expired' }, 409);
        if (
          !(await deps.store.claimStart(
            `${bindingKey('attempt')}:${session.sessionId}`,
            session.expiresAtMs + RECEIPT_RETENTION_MS
          ))
        )
          return c.json({
            journeyId: '',
            receipt: {
              status: 'JOURNEY_RECEIPT_DENIED_DUPLICATE',
              message: 'Attempt already started.',
            },
          });
        const response = report(await deps.telemetry.startJourney());
        if (
          response.receipt.status === 'JOURNEY_RECEIPT_VALID' &&
          journeyId(response.journeyId)
        )
          await deps.store.bind(
            bindingKey(response.journeyId),
            session.sessionId,
            session.expiresAtMs + RECEIPT_RETENTION_MS
          );
        return c.json(response);
      }
      if (
        !journeyId(body.journeyId) ||
        (await deps.store.get(bindingKey(body.journeyId))) !== session.sessionId
      )
        return c.json({ error: 'Journey scope mismatch' }, 403);
      if (event === 'progress') {
        if (
          ![0.25, 0.5, 0.75].includes(Number(body.progress)) ||
          typeof body.progress !== 'number' ||
          deps.now() >= session.expiresAtMs
        )
          return c.json({ error: 'Invalid daily milestone' }, 400);
        return c.json(
          report(
            await deps.telemetry.journeyProgress({
              journeyId: body.journeyId,
              progress: body.progress,
              action: 'daily_lap_progress',
            })
          )
        );
      }
      if (event === 'end') {
        if (typeof body.complete !== 'boolean')
          return c.json({ error: 'Invalid completion status' }, 400);
        if (body.complete) {
          const raw = await deps.store.get(
            receiptKey(actor.subredditId, session.sessionId)
          );
          if (!raw) return c.json({ error: 'Verified finish required' }, 409);
          const receipt = parseVerificationReceipt(raw);
          if (
            !owned(receipt.session) ||
            receipt.session.challengeHash !== session.challengeHash ||
            receipt.session.day !== session.day ||
            deps.now() >= receipt.response.verifiedAtMs + RECEIPT_RETENTION_MS
          )
            return c.json({ error: 'Verified finish scope mismatch' }, 403);
        }
        return c.json(
          report(
            await deps.telemetry.endJourney({
              journeyId: body.journeyId,
              complete: body.complete,
            })
          )
        );
      }
      return c.json({ error: 'Unsupported telemetry event' }, 404);
    } catch {
      // Telemetry availability never changes a race result or an account streak.
      return c.json({
        receipt: {
          status: 'JOURNEY_RECEIPT_UNSPECIFIED',
          message: 'Telemetry temporarily unavailable.',
        },
      });
    }
  });
  return app;
}
