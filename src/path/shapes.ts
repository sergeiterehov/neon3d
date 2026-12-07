import type { PathNode, Subpath } from '../types/project';
import { makeId } from '../lib/id';
import { scaleSubpathToLength } from './edit';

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
  const corner = (x: number, y: number): PathNode => ({
    x,
    y,
    kind: r > 1e-6 ? 'fillet' : 'corner',
    fillet: r > 1e-6 ? r : undefined,
  });
  return {
    id: makeId('path'),
    closed: true,
    seamOffset: 0,
    nodes: [
      corner(cx - w, cy + h),
      corner(cx + w, cy + h),
      corner(cx + w, cy - h),
      corner(cx - w, cy - h),
    ],
  };
}

export function createSampleSubpath() {
  const fitted = scaleSubpathToLength(createRoundedRectSubpath(440, 260, 40), 1325);
  fitted.seamOffset = 100;
  return fitted;
}
