import type { Track } from '../shared/track';
import { createMinimapGeometry } from './circuit-minimap';

export function renderCoursePreview(track: Track): void {
  const preview = document.getElementById('course-preview');
  const route = document.getElementById('course-preview-route');
  const bridges = document.getElementById('course-preview-bridges');
  const start = document.getElementById('course-preview-start');
  if (!preview || !route || !bridges || !start) return;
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
  preview.hidden = false;
}
