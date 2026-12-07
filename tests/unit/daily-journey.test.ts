import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createDailyJourneyController,
  type DailyJourneyTransport,
} from '../../src/client/daily-journey';
function setup() {
  const events: unknown[] = [];
  const transport: DailyJourneyTransport = {
    ready: async () => {
      events.push('ready');
    },
    start: async (session) => {
      events.push(['start', session]);
      return true;
    },
    progress: async (progress) => {
      events.push(['progress', progress]);
    },
    end: async (complete) => {
      events.push(['end', complete]);
    },
  };
  return {
    events,
    transport,
    journey: createDailyJourneyController(transport),
  };
}
test('ready once, explicit start, single ordered 25/50/75 milestones and verified completion', async () => {
  const h = setup();
  h.journey.ready();
  h.journey.ready();
  h.journey.progress(1, 1); // Home preview never creates a journey.
  h.journey.start(1, 'session');
  for (const progress of [0, 0.2, 0.26, 0.26, 0.8, 1])
    h.journey.progress(1, progress);
  h.journey.finish(1, true);
  h.journey.finish(1, true);
  await h.journey.settled();
  assert.deepEqual(h.events, [
    'ready',
    ['start', 'session'],
    ['progress', 0.25],
    ['progress', 0.5],
    ['progress', 0.75],
    ['end', true],
  ]);
});
test('abandonment and retries finish the previous attempt before opening a fresh journey', async () => {
  const h = setup();
  h.journey.start(1, 'first');
  h.journey.abandon(1);
  h.journey.start(2, 'second');
  h.journey.start(3, 'third');
  h.journey.finish(2, true);
  h.journey.progress(2, 1); // stale callbacks cannot complete a retry
  h.journey.finish(3, false);
  await h.journey.settled();
  assert.deepEqual(h.events, [
    ['start', 'first'],
    ['end', false],
    ['start', 'second'],
    ['end', false],
    ['start', 'third'],
    ['end', false],
  ]);
});
test('denied start never auto-starts progress/end, and analytics exceptions are contained', async () => {
  const h = setup();
  h.transport.start = async () => false;
  h.journey.start(1, 'denied');
  h.journey.progress(1, 0.75);
  h.journey.finish(1, true);
  await h.journey.settled();
  assert.deepEqual(h.events, []);
  h.transport.ready = async () => {
    throw new Error('offline');
  };
  h.transport.start = async () => {
    throw new Error('offline');
  };
  h.journey.ready();
  h.journey.start(2, 'offline');
  h.journey.progress(2, 0.5);
  h.journey.finish(2, true);
  await h.journey.settled();
  assert.deepEqual(h.events, []);
});
