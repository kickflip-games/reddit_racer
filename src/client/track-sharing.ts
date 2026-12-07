import { context, showShareSheet } from '@devvit/web/client';
import { createTrackShare } from '../shared/track-share';
import type { TrackShare } from '../shared/track-share';
import type { Track } from '../shared/track';

type Selection =
  | {
      kind: 'seed';
      seed: string;
      payload: Promise<TrackShare | undefined>;
      post: typeof context.postId;
    }
  | { kind: 'daily'; day: string; post: typeof context.postId };

export function initializeTrackSharing() {
  const panel = document.getElementById('track-share-controls')!;
  const share = document.getElementById('share-track-button')!;
  const copy = document.getElementById('copy-seed-button')!;
  const status = document.getElementById('share-track-status')!;
  let current: Selection | undefined;
  let visible: Selection | undefined;
  let attempt: { id: number; selection: Selection | undefined } | undefined;
  let generation = 0;
  function render(selection?: Selection, results = false) {
    generation++;
    visible = selection;
    panel.hidden = share.hidden = !selection;
    copy.hidden = selection?.kind !== 'seed' || results;
    share.removeAttribute('disabled');
    status.textContent = '';
  }
  share.addEventListener('click', async () => {
    const selected = visible;
    if (!selected) return;
    const version = generation;
    share.setAttribute('disabled', '');
    status.textContent = 'Preparing…';
    try {
      if (!selected.post) throw new Error('No Reddit post');
      if (selected.kind === 'daily') {
        await showShareSheet({
          post: selected.post,
          title: `The Daily Lap · ${selected.day}`,
          text: `Race the ${selected.day} UTC circuit in The Daily Lap.`,
        });
      } else {
        const payload = await selected.payload;
        if (version !== generation) return;
        if (!payload) throw new Error('Canonical course unavailable');
        await showShareSheet({
          post: selected.post,
          title: 'Race this track',
          text: `Try seed ${selected.seed} in The Daily Lap.`,
          data: JSON.stringify(payload),
        });
      }
      if (version === generation) {
        if (selected.kind === 'seed') copy.hidden = false;
        status.textContent =
          selected.kind === 'seed' ? 'No share options? Copy seed.' : '';
      }
    } catch {
      if (version === generation) {
        if (selected.kind === 'seed') copy.hidden = false;
        status.textContent =
          selected.kind === 'seed'
            ? 'Sharing unavailable. Copy seed instead.'
            : 'Sharing unavailable. Try again.';
      }
    } finally {
      if (version === generation && visible) share.removeAttribute('disabled');
    }
  });
  copy.addEventListener('click', async () => {
    const selected = visible;
    if (selected?.kind !== 'seed') return;
    const version = generation;
    try {
      await navigator.clipboard.writeText(selected.seed);
      if (version === generation)
        status.textContent = `Copied: ${selected.seed}`;
    } catch {
      if (version === generation)
        status.textContent = `Copy manually: ${selected.seed}`;
    }
  });
  return {
    clear() {
      current = undefined;
      attempt = undefined;
      render();
    },
    set(seed: string, track: Track) {
      // Hash this course once, before racing. Completed attempts retain this
      // exact payload even if later wall-clock dates or generators change.
      current = {
        kind: 'seed',
        seed,
        post: context?.postId,
        payload: createTrackShare(seed, track).catch(() => undefined),
      };
      render(current);
    },
    setDaily(day: string) {
      current = { kind: 'daily', day, post: context?.postId };
      render();
    },
    onAttemptStart({ attemptId }: { attemptId: number }) {
      attempt = { id: attemptId, selection: current };
      render();
    },
    onLapComplete({ attemptId }: { attemptId: number }) {
      if (attempt?.id === attemptId) render(attempt.selection, true);
    },
  };
}
