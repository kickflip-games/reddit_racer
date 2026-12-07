import {
  generateHybridCourseCandidate,
  type WorkshopOptions,
} from '../shared/hybrid-course-candidate';
import { SCHEDULED_HYBRID_VERSION } from '../shared/experimental-course-version';
import { hashTrack } from '../shared/track';
import type { PracticeCourse } from './practice-course';
import { workshopCalendar } from './track-workshop-calendar';

type CalendarItem = { seed: string; kind: string; centreline: string };
const dates: Record<string, CalendarItem> = workshopCalendar;

/** Debug build only. Saved shares, ranked posts and the normal seed generator do not use this path. */
export async function loadWorkshopPractice(
  input: string
): Promise<PracticeCourse | null> {
  const date = /^workshop-(\d{4}-\d{2}-\d{2})$/i.exec(input.trim())?.[1];
  if (!date) return null;
  const item = Object.hasOwn(dates, date) ? dates[date] : undefined;
  if (!item) throw Error('Choose a workshop date from Dec 8 through Jan 6.');
  const kind = item.kind;
  const piece =
    kind === 'spiral' || kind === 'switchbacks' || kind === 'boomerang'
      ? kind
      : undefined;
  const composition =
    kind === 'footprint' || kind === 'footprintgap'
      ? 'footprint'
      : kind === 'fold' || kind === 'under' || kind === 'double'
        ? kind
        : undefined;
  const opts: WorkshopOptions = {
    ...(piece ? { piece } : {}),
    ...(composition ? { composition } : {}),
    jump: kind === 'footprintgap',
    featureFirst: true,
    tuned: true,
  };
  const { track, diagnostics } = generateHybridCourseCandidate(
    item.seed,
    1,
    SCHEDULED_HYBRID_VERSION,
    'lightning-bolt',
    opts
  );
  if (!track || diagnostics.codes.length)
    throw Error('This workshop track did not pass geometry checks.');
  const centreline = JSON.stringify(
    track.samples.map(({ x, y, z }) => [x, y, z])
  );
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(centreline)
  );
  if (
    Array.from(new Uint8Array(digest), (n) =>
      n.toString(16).padStart(2, '0')
    ).join('') !== item.centreline
  )
    throw Error('This workshop track did not match the tested course.');
  return {
    track,
    seed: item.seed,
    trackHash: await hashTrack(track),
    fallbackUsed: false,
  };
}
