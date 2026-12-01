import { createMinimapGeometry, sampleMinimap } from './circuit-minimap';
import type { DailyChallengeView } from '../shared/daily-challenge';

/** Project only the validated, immutable course returned for this Reddit post. */
export function renderDailyPostPreview(
  container: HTMLElement,
  challenge: DailyChallengeView['challenge']
): void {
  const geometry = createMinimapGeometry(challenge.track);
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 160 160');
  svg.setAttribute('role', 'img');
  svg.setAttribute(
    'aria-label',
    `${challenge.day} daily circuit, top-down view`
  );
  const path = (d: string, className: string) => {
    const node = document.createElementNS(namespace, 'path');
    node.setAttribute('d', d);
    node.setAttribute('class', className);
    svg.append(node);
  };
  path(geometry.path, 'preview-road-edge');
  path(geometry.path, 'preview-road');
  for (const bridge of geometry.bridges) {
    path(bridge.path, 'preview-road-edge');
    path(bridge.path, 'preview-road');
  }
  const start = sampleMinimap(geometry, challenge.track.startS);
  const ahead = sampleMinimap(geometry, challenge.track.startS + 2);
  const dx = ahead.x - start.x;
  const dy = ahead.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  path(
    `M${start.x - (dy / length) * 3} ${start.y + (dx / length) * 3}L${start.x + (dy / length) * 3} ${start.y - (dx / length) * 3}`,
    'preview-finish'
  );
  container.replaceChildren(svg);
  container.dataset.trackHash = challenge.trackHash;
  container.dataset.challengeHash = challenge.challengeHash;
  container.dataset.day = challenge.day;
  container.dataset.state = 'ready';
  container.hidden = false;
}
