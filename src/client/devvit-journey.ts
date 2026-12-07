import { createTelemetryClient } from '@devvit/analytics/client/reddit';
import { createDailyJourneyController } from './daily-journey';

/** SDK owns native journey storage; only a verified ranked session is attached. */
export function createDevvitDailyJourney() {
  let sessionId: string | undefined;
  const client = createTelemetryClient({
    // Bound stalled analytics requests so retries cannot hold up the event queue.
    fetch: async (input, init) => {
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : {};
      const payload = typeof body === 'object' && body !== null ? body : {};
      return fetch(input, {
        ...init,
        signal: AbortSignal.timeout(1500),
        body: JSON.stringify({
          ...payload,
          ...(sessionId ? { sessionId } : {}),
        }),
      });
    },
  });
  return createDailyJourneyController({
    ready: () => client.appReady(),
    start: async (admittedSession) => {
      sessionId = admittedSession;
      // A deliberate retry is a fresh journey, even within the SDK idle window.
      client.clearJourneyId();
      const response = await client.startJourney();
      return (
        response.receipt.status === 'JOURNEY_RECEIPT_VALID' &&
        !!response.journeyId
      );
    },
    progress: (progress) =>
      client.progress({ progress, action: 'daily_lap_progress' }),
    end: async (complete) => {
      try {
        return await client.endJourney({ complete });
      } finally {
        client.clearJourneyId();
        sessionId = undefined;
      }
    },
  });
}

/** One SDK journey client and ordered queue per expanded document. */
export const dailyJourney = createDevvitDailyJourney();
