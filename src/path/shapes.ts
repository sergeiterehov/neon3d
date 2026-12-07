import type { PathNode, Subpath } from '../types/project';
import { makeId } from '../lib/id';
import { scaleSubpathToLength } from './edit';

const KAPPA = 0.5522847498307936;

/** Closed rounded rectangle centered at (cx, cy), clockwise. */
export function createRoundedRectSubpath(
  width: number,
  height: number,
  radius: number,
  cx = 0,
  cy = 0,
): Subpath {
  const w = width / 2;
  const h = height / 2;
  const r = Math.max(0, Math.min(radius, w, h));
  const k = r * KAPPA;
  if (r <= 1e-6) {
    return {
      id: makeId('path'),
      closed: true,
      seamOffset: 0,
      nodes: [
        { x: cx - w, y: cy + h },
        { x: cx + w, y: cy + h },
        { x: cx + w, y: cy - h },
        { x: cx - w, y: cy - h },
      ],
    };
  }
  const nodes: PathNode[] = [
    { x: cx - w + r, y: cy + h },
    { x: cx + w - r, y: cy + h, out: { x: cx + w - r + k, y: cy + h } },
    { x: cx + w, y: cy + h - r, in: { x: cx + w, y: cy + h - r + k } },
    { x: cx + w, y: cy - h + r, out: { x: cx + w, y: cy - h + r - k } },
    { x: cx + w - r, y: cy - h, in: { x: cx + w - r + k, y: cy - h } },
    { x: cx - w + r, y: cy - h, out: { x: cx - w + r - k, y: cy - h } },
    { x: cx - w, y: cy - h + r, in: { x: cx - w, y: cy - h + r - k } },
    { x: cx - w, y: cy + h - r, out: { x: cx - w, y: cy + h - r + k } },
  ];
  nodes[0].in = { x: cx - w + r - k, y: cy + h };
  return { id: makeId('path'), closed: true, seamOffset: 0, nodes };
}

export function createSampleSubpath() {
  const fitted = scaleSubpathToLength(createRoundedRectSubpath(440, 260, 40), 1325);
  fitted.seamOffset = 100;
  return fitted;
}
