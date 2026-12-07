/** Session ordering is independent of rendering and score persistence. */
export type DailyJourneyTransport = {
  ready: () => Promise<unknown>;
  start: (sessionId: string) => Promise<boolean>;
  progress: (value: number) => Promise<unknown>;
  end: (complete: boolean) => Promise<unknown>;
};
type Attempt = { id: number; started: boolean; milestone: number };
export function createDailyJourneyController(transport: DailyJourneyTransport) {
  let active: Attempt | undefined;
  let queue = Promise.resolve();
  let ready = false;
  const enqueue = (work: () => Promise<unknown>) => {
    queue = queue.then(work).then(
      () => {},
      () => {}
    );
  };
  const end = (attempt: Attempt, complete: boolean) => {
    enqueue(async () => {
      if (attempt.started) await transport.end(complete);
    });
  };
  return {
    ready() {
      if (ready) return;
      ready = true;
      enqueue(transport.ready);
    },
    start(id: number, sessionId: string) {
      if (active) end(active, false);
      const attempt: Attempt = { id, started: false, milestone: 0 };
      active = attempt;
      enqueue(async () => {
        attempt.started = await transport.start(sessionId);
      });
    },
    progress(id: number, value: number) {
      const attempt = active;
      if (!attempt || attempt.id !== id || !Number.isFinite(value)) return;
      for (const milestone of [0.25, 0.5, 0.75]) {
        if (milestone <= attempt.milestone || milestone > value) continue;
        attempt.milestone = milestone;
        enqueue(async () => {
          if (attempt.started) await transport.progress(milestone);
        });
      }
    },
    finish(id: number, verified: boolean) {
      if (!active || active.id !== id) return;
      end(active, verified);
      active = undefined;
    },
    abandon(id?: number) {
      if (!active || (id !== undefined && active.id !== id)) return;
      end(active, false);
      active = undefined;
    },
    /** Test/diagnostic drain; gameplay never waits on telemetry. */
    settled: () => queue,
  };
}
