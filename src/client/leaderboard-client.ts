import { formatResultTicks, resultPosition } from './result-presentation';
import { api } from './api';
import { verifiedLeaderLabel } from './verified-leader';
import type { DailyChallenge } from '../shared/daily-challenge';
import {
  parseLeaderboardView,
  type LeaderboardRow,
  type LeaderboardView,
} from '../shared/leaderboard';
import type { VerifiedRunResponse } from '../shared/ranked-race';
import type { Track } from '../shared/track';
import { withRequestDeadline } from './request-deadline';

export type LeaderboardController = {
  dispose: () => void;
  onAttemptStart: (attempt: { attemptId: number }) => void;
  onResults: (attempt: {
    attemptId: number;
    mode: 'practice' | 'ranked';
  }) => void;
  recordVerified: (attemptId: number, receipt: VerifiedRunResponse) => void;
};

const panelOwners = new WeakMap<HTMLElement, symbol>();

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing leaderboard element: ${id}`);
  return found;
}

function seconds(ticks: number): string {
  return `${formatResultTicks(ticks)}s`;
}

function fillRows(table: HTMLElement, rows: LeaderboardRow[]): void {
  const body = table.querySelector('tbody');
  if (!body) throw new Error('Missing leaderboard table body');
  body.replaceChildren();
  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.dataset.self = String(row.isSelf);
    for (const text of [
      String(row.rank),
      `${row.username}${row.isSelf ? ' · you' : ''}`,
      seconds(row.finishTicks),
    ]) {
      const cell = document.createElement('td');
      cell.textContent = text;
      tr.append(cell);
    }
    body.append(tr);
  }
}

/** Only post-bound board queries leave this controller. Session tokens stay in memory. */
export function createLeaderboardController(
  challenge: DailyChallenge,
  onVerifiedLeader?: (attemptId: number) => void,
  paceCarTrack?: Track
): LeaderboardController {
  const panel = element('leaderboard');
  const card = element('card');
  const status = element('leaderboard-status');
  const top = element('leaderboard-top');
  const paceCar = document.createElement('p');
  paceCar.className = 'pace-car-benchmark';
  paceCar.hidden = true;
  top.after(paceCar);
  let paceCarTime: Promise<number | null> | undefined;
  const nearby = element('leaderboard-nearby');
  const me = element('leaderboard-me');
  const outcome = element('leaderboard-outcome');
  const summary = element('result-summary');
  const position = element('result-position');
  const rank = element('result-rank');
  const rankLabel = element('result-rank-label');
  let celebratedAttempt: number | undefined;
  const target = element('result-target');
  const detailsElement = element('leaderboard-details');
  if (!(detailsElement instanceof HTMLDetailsElement))
    throw new Error('Missing standings disclosure');
  const details = detailsElement;
  const refreshElement = element('leaderboard-refresh');
  if (!(refreshElement instanceof HTMLButtonElement))
    throw new Error('Missing leaderboard refresh button');
  const refresh = refreshElement;
  const owner = Symbol('leaderboard-controller');
  panelOwners.set(panel, owner);
  const listeners = new AbortController();
  let disposed = false;
  // Format the server's race day in UTC, never the viewer's local timezone.
  const raceDate = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${challenge.day}T00:00:00Z`));
  element('leaderboard-day').textContent = `${raceDate} · UTC`;
  let currentAttempt = 0;
  let showingResults = false;
  let receipt: VerifiedRunResponse | undefined;
  let request: AbortController | undefined;
  let requestVersion = 0;
  let resultMode: 'practice' | 'ranked' = 'practice';

  function ownsPanel(): boolean {
    return panelOwners.get(panel) === owner;
  }
  function active(): boolean {
    return !disposed && ownsPanel();
  }

  function clearRows(): void {
    paceCar.hidden = true;
    position.hidden = true;
    rank.textContent = '';
    rankLabel.textContent = '';
    card.dataset.leader = 'false';
    fillRows(top, []);
    fillRows(nearby, []);
    top.hidden = true;
    nearby.hidden = true;
    me.textContent = '';
    outcome.textContent = '';
    outcome.hidden = true;
    target.textContent = '';
    target.hidden = true;
  }

  function unrankedExplanation(): string {
    return receipt
      ? 'Saved · position unavailable.'
      : resultMode === 'practice'
        ? 'Not ranked.'
        : '';
  }

  function render(view: LeaderboardView): void {
    clearRows();
    if (view.status === 'expired') {
      panel.dataset.state = 'expired';
      status.textContent = 'These daily standings are no longer retained.';
      me.textContent = unrankedExplanation();
      return;
    }
    panel.dataset.state = view.top.length ? 'ready' : 'empty';
    status.textContent = view.top.length
      ? ''
      : 'No saved times yet for this circuit.';
    fillRows(top, view.top);
    top.hidden = !view.top.length;
    if (view.viewer === 'signed-out') {
      me.textContent =
        resultMode === 'practice'
          ? 'Not ranked · sign in to save a daily time.'
          : 'Sign in to save a daily time.';
    } else if (view.me) {
      me.textContent = receipt
        ? 'Saved · position unavailable.'
        : unrankedExplanation();
      const additional = view.nearby.filter(
        (row) =>
          !view.top.some(
            (topRow) =>
              topRow.username === row.username &&
              topRow.rank === row.rank &&
              topRow.finishTicks === row.finishTicks
          )
      );
      fillRows(nearby, additional);
      nearby.hidden = !additional.length;
      const faster = view.nearby
        .filter((row) => view.me && row.finishTicks < view.me.finishTicks)
        .at(-1);
      if (faster) {
        target.textContent = `Next target: ${faster.username} · ${seconds(faster.finishTicks)} (${seconds(view.me.finishTicks - faster.finishTicks)} ahead)`;
        target.hidden = false;
      }
    } else {
      me.textContent = receipt
        ? 'Time saved · your daily position is not available yet.'
        : 'You have no saved daily time yet.';
    }
    const presentation = resultPosition(view, receipt);
    if (presentation) {
      card.dataset.best = String(view.outcome?.isPersonalBest);
      position.hidden = false;
      rank.textContent = presentation.rank;
      rankLabel.textContent = presentation.label;
      me.textContent = '';
      const kicker = document.getElementById('card-kicker');
      if (kicker) kicker.textContent = presentation.kicker;
      outcome.textContent = presentation.delta;
      outcome.hidden = !presentation.delta;
    }
    const leaderLabel = verifiedLeaderLabel(view, receipt);
    if (leaderLabel) {
      card.dataset.leader = 'true';
      if (celebratedAttempt !== currentAttempt) {
        celebratedAttempt = currentAttempt;
        onVerifiedLeader?.(currentAttempt);
      }
    }
  }

  async function load(): Promise<void> {
    if (!active() || !showingResults) return;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const version = ++requestVersion;
    const attemptId = currentAttempt;
    const sessionId = receipt?.sessionId;
    panel.dataset.state = 'loading';
    status.textContent = 'Loading daily standings…';
    refresh.disabled = true;
    clearRows();
    me.textContent = receipt ? 'Updating standings…' : unrankedExplanation();
    try {
      const value = await withRequestDeadline(
        (signal) =>
          api.getLeaderboard.query(sessionId ? { sessionId } : {}, { signal }),
        { signal: controller.signal }
      );
      if (
        !active() ||
        controller.signal.aborted ||
        version !== requestVersion ||
        attemptId !== currentAttempt ||
        !showingResults
      )
        return;
      const view = parseLeaderboardView(value);
      if (
        view.challengeId !== challenge.id ||
        view.challengeHash !== challenge.challengeHash ||
        view.day !== challenge.day ||
        view.simulationHz !== challenge.simulationHz ||
        (view.outcome !== null &&
          (view.outcome.sessionId !== sessionId ||
            receipt === undefined ||
            (view.outcome.isPersonalBest
              ? view.outcome.personalBestTicks !== receipt.finishTicks
              : view.outcome.personalBestTicks > receipt.finishTicks)))
      )
        throw new Error('Daily standings do not match this circuit.');
      render(view);
      if (paceCarTrack && view.status === 'available') {
        // The read-only rendering stays independent of the official rows.
        const pending = (paceCarTime ??= import('../shared/pace-car')
          .then(({ paceCarFinishTicks }) => paceCarFinishTicks(paceCarTrack))
          .catch(() => null));
        void pending
          .then(async (finishTicks) => {
            if (finishTicks === null) return;
            const { paceCarTimePosition } = await import('../shared/pace-car');
            if (!active() || version !== requestVersion || !showingResults)
              return;
            const comparison = paceCarTimePosition(finishTicks, view.top);
            paceCar.textContent =
              `Pace Car · Bot · ${seconds(finishTicks)} · ` +
              (comparison === null
                ? 'Outside top 20'
                : `#${comparison} by time`);
            paceCar.hidden = false;
          })
          .catch(() => {
            /* Benchmark failure must not affect the standings. */
          });
      }
    } catch {
      if (
        !active() ||
        controller.signal.aborted ||
        version !== requestVersion ||
        attemptId !== currentAttempt ||
        !showingResults
      )
        return;
      panel.dataset.state = 'error';
      status.textContent = 'Daily standings are unavailable. Try refreshing.';
      clearRows();
      me.textContent = unrankedExplanation();
    } finally {
      if (active() && version === requestVersion) refresh.disabled = false;
    }
  }

  refresh.addEventListener('click', () => void load(), {
    signal: listeners.signal,
  });
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      requestVersion++;
      request?.abort();
      request = undefined;
      listeners.abort();
      currentAttempt = 0;
      showingResults = false;
      receipt = undefined;
      paceCar.remove();
      if (!ownsPanel()) return;
      panelOwners.delete(panel);
      panel.hidden = true;
      summary.hidden = true;
      details.open = false;
      panel.dataset.state = 'idle';
      card.dataset.leaderboard = 'false';
      refresh.disabled = false;
      status.textContent = '';
      clearRows();
    },
    onAttemptStart({ attemptId }) {
      if (!active()) return;
      request?.abort();
      requestVersion++;
      currentAttempt = attemptId;
      showingResults = false;
      receipt = undefined;
      panel.hidden = true;
      summary.hidden = true;
      details.open = false;
      panel.dataset.state = 'idle';
      card.dataset.leaderboard = 'false';
      refresh.disabled = false;
      clearRows();
    },
    recordVerified(attemptId, verified) {
      if (!active()) return;
      if (attemptId === currentAttempt) receipt = verified;
    },
    onResults({ attemptId, mode }) {
      if (!active()) return;
      if (attemptId !== currentAttempt) return;
      showingResults = true;
      resultMode = mode;
      details.open = false;
      panel.hidden = false;
      summary.hidden = false;
      card.dataset.leaderboard = 'true';
      void load();
    },
  };
}
