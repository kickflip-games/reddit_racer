import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getRequestListener } from '@hono/node-server';
import { createServer, context } from '@devvit/web/server';
import { telemetry } from '@devvit/analytics/server/reddit';
import { TelemetryMock } from '@devvit/analytics/server/reddit/test';
import {
  installGlobalConfig,
  makeConfig,
  MOCK_HEADERS,
} from '@devvit/shared-types/test/index.js';
import { TelemetryPluginDefinition } from '@devvit/protos/types/devvit/plugin/telemetry/telemetry.js';
import { createJourneyRouter } from '../../src/server/routes/journeys';
import {
  serializeRankedSession,
  serializeVerificationReceipt,
  sessionKey,
  receiptKey,
} from '../../src/server/core/ranked-races';
import { dailyChallengeId } from '../../src/shared/daily-challenge';

const now = Date.parse('2026-12-07T12:00:00Z');
const session = {
  schemaVersion: 1,
  sessionId: '00000000-0000-4000-8000-000000000001',
  userId: 't2_testuser',
  subredditId: 't5_testsub',
  postId: 't3_race',
  day: '2026-12-07',
  challengeId: dailyChallengeId('t5_testsub', '2026-12-07'),
  challengeHash: 'a'.repeat(64),
  trackHash: 'b'.repeat(64),
  simulationVersion: 'fixture',
  handlingVersion: 'fixture',
  simulationHz: 120,
  createdAtMs: now,
  expiresAtMs: now + 300000,
} as const;
const receipt = {
  schemaVersion: 1,
  session,
  replayFingerprint: 'c'.repeat(64),
  response: {
    sessionId: session.sessionId,
    challengeId: session.challengeId,
    challengeHash: session.challengeHash,
    finishTicks: 120,
    simulationHz: 120,
    finishTimeMs: 1000,
    verifiedAtMs: now + 1000,
  },
} as const;

test('real pinned SDK emits native STARTED/COMPLETED headers only for accepted daily telemetry', async (t) => {
  const mock = new TelemetryMock();
  let failure = false,
    denied = false;
  const plugin = {
    StartJourney: mock.plugin.StartJourney.bind(mock.plugin),
    JourneyInteraction: mock.plugin.JourneyInteraction.bind(mock.plugin),
    AppReady: mock.plugin.AppReady.bind(mock.plugin),
    JourneyProgress: async (
      ...args: Parameters<typeof mock.plugin.JourneyProgress>
    ) => {
      if (failure) throw new Error('analytics unavailable');
      const response = await mock.plugin.JourneyProgress(...args);
      return {
        ...response,
        receipt: { status: denied ? 2 : 1, message: 'fixture' },
        shouldNotifyClient: true,
      };
    },
    EndJourney: async (...args: Parameters<typeof mock.plugin.EndJourney>) => {
      if (failure) throw new Error('analytics unavailable');
      return {
        ...(await mock.plugin.EndJourney(...args)),
        shouldNotifyClient: true,
      };
    },
  };
  installGlobalConfig(
    makeConfig({ plugins: { [TelemetryPluginDefinition.fullName]: plugin } })
  );
  const values = new Map([
    [
      sessionKey(session.subredditId, session.sessionId),
      serializeRankedSession(session),
    ],
  ]);
  const app = createJourneyRouter({
    telemetry,
    context: () => ({
      subredditId: context.subredditId ?? '',
      postId: context.postId ?? '',
      ...(context.userId ? { userId: context.userId } : {}),
    }),
    store: {
      get: async (key) => values.get(key),
      claimStart: async (key) => {
        if (values.has(key)) return false;
        values.set(key, '1');
        return true;
      },
      bind: async (key, value) => {
        values.set(key, value);
      },
    },
    now: () => now + 2000,
  });
  const server = createServer(getRequestListener(app.fetch));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing test server');
  const post = (
    event: string,
    body: unknown,
    headers = { ...MOCK_HEADERS, 'devvit-post': session.postId }
  ) =>
    fetch(`http://127.0.0.1:${address.port}/journey/${event}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const ready = await post('app-ready', {});
  assert.equal(ready.status, 200);
  assert.equal(mock.getAppReadyEvents().length, 1);
  const start = await post('start', { sessionId: session.sessionId });
  const started: unknown = await start.json();
  if (
    typeof started !== 'object' ||
    started === null ||
    !('journeyId' in started) ||
    typeof started.journeyId !== 'string'
  )
    throw new Error('Missing SDK journey');
  const duplicateStart = await post('start', { sessionId: session.sessionId });
  assert.match(await duplicateStart.text(), /JOURNEY_RECEIPT_DENIED_DUPLICATE/);
  assert.equal(mock.getJourneys().length, 1);
  const payload = {
    sessionId: session.sessionId,
    journeyId: started.journeyId,
  };
  const progress = await post('progress', { ...payload, progress: 0.25 });
  assert.equal(progress.headers.get('x-devvit-user-progress'), 'STARTED');
  assert.match(progress.headers.get('cache-control') ?? '', /no-store/);
  assert.equal((await post('end', { ...payload, complete: true })).status, 409);
  assert.equal(mock.getJourney(started.journeyId)?.endRequest, undefined);
  values.set(
    receiptKey(session.subredditId, session.sessionId),
    serializeVerificationReceipt(receipt)
  );
  const complete = await post('end', { ...payload, complete: true });
  assert.equal(complete.headers.get('x-devvit-user-progress'), 'COMPLETED');
  assert.equal(mock.getJourney(started.journeyId)?.endRequest?.complete, true);
  const abandoned = await post('end', { ...payload, complete: false });
  assert.equal(abandoned.headers.get('x-devvit-user-progress'), null);
  assert.equal(
    (await post('progress', { ...payload, progress: 1 })).status,
    400
  );
  assert.equal(
    (await post('end', { ...payload, journeyId: 'another', complete: true }))
      .status,
    403
  );
  assert.equal(
    (
      await post(
        'start',
        { sessionId: session.sessionId },
        {
          ...MOCK_HEADERS,
          'devvit-user': 't2_someoneelse',
          'devvit-post': session.postId,
        }
      )
    ).status,
    403
  );
  assert.equal(
    (
      await post(
        'start',
        { sessionId: session.sessionId },
        { ...MOCK_HEADERS, 'devvit-user': '', 'devvit-post': session.postId }
      )
    ).status,
    403
  );
  denied = true;
  const refused = await post('progress', { ...payload, progress: 0.5 });
  assert.equal(refused.headers.get('x-devvit-user-progress'), null);
  failure = true;
  const outage = await post('end', { ...payload, complete: true });
  assert.equal(outage.headers.get('x-devvit-user-progress'), null);
  assert.match(await outage.text(), /JOURNEY_RECEIPT_UNSPECIFIED/);
});
