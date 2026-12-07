import type { MonthlyDailyFamily } from '../shared/monthly-daily-course';
import type { Track } from '../shared/track';
import { createMinimapGeometry } from './circuit-minimap';

export const courseNames: Readonly<Record<MonthlyDailyFamily, string>> = {
  classic: 'Classic circuit',
  cloverleaf: 'Cloverleaf',
  'ridge-switchbacks': 'Ridge Switchbacks',
  accordion: 'Accordion',
  'figure-eight': 'Figure Eight',
  'lobe-and-hook': 'Lobe & Hook',
  'stem-loop': 'Lollipop',
  'folded-eight': 'Folded Eight',
  'corkscrew-hill': 'Corkscrew Hill',
  'boomerang-gap': 'Boomerang Gap',
  'braided-bridges': 'Braided Bridges',
  paperclip: 'Paperclip',
  'lightning-bolt': 'Lightning Bolt',
  pretzel: 'Pretzel',
};

export const practiceLayouts = [
  'corkscrew-hill',
  'boomerang-gap',
  'braided-bridges',
  'paperclip',
  'lightning-bolt',
  'pretzel',
] as const;

export type PracticeLayout = (typeof practiceLayouts)[number];

export function dailyCourseName(
  track: Pick<Track, 'seed' | 'generatorVersion'>
): string {
  // The active stored track is authoritative, including a dated classic fallback.
  if (/^month-v2:safety:\d{4}-\d{2}-\d{2}:classic$/.test(track.seed))
    return courseNames.classic;
  const family =
    track.seed.match(/\|(?:month-v2|mix-v1)\|([a-z-]+)$/)?.[1] ??
    track.seed.match(
      /^month-v2:safety:\d{4}-\d{2}-\d{2}:([a-z-]+):[12]$/
    )?.[1] ??
    track.seed.match(
      /^mixed-daily-v1:safety:([a-z-]+):\d{4}-\d{2}-\d{2}$/
    )?.[1];
  for (const [key, name] of Object.entries(courseNames))
    if (key === family) return name;
  return 'Daily circuit';
}

export function renderCoursePreview(track: Track, name: string): void {
  const preview = document.getElementById('course-preview');
  const route = document.getElementById('course-preview-route');
  const bridges = document.getElementById('course-preview-bridges');
  const start = document.getElementById('course-preview-start');
  const caption = document.getElementById('course-preview-name');
  if (!preview || !route || !bridges || !start || !caption) return;
  const geometry = createMinimapGeometry(track);
  route.setAttribute('d', geometry.path);
  const point = geometry.points[0];
  if (!point) return;
  start.setAttribute('cx', String(point.x));
  start.setAttribute('cy', String(point.y));
  bridges.replaceChildren(
    ...geometry.bridges.map(({ path }) => {
      const bridge = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'path'
      );
      bridge.setAttribute('d', path);
      return bridge;
    })
  );
  caption.textContent = name;
  preview.hidden = false;
}
