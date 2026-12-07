import type { Subpath, Vec2 } from '../types/project';
import { flattenSubpath } from './segments';

export interface SelectionRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function rectOf(a: Vec2, b: Vec2): SelectionRect {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
}

function inside(rect: SelectionRect, point: Vec2): boolean {
  return (
    point.x >= rect.minX &&
    point.x <= rect.maxX &&
    point.y >= rect.minY &&
    point.y <= rect.maxY
  );
}

function orientation(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2): boolean {
  const d1 = orientation(p3, p4, p1);
  const d2 = orientation(p3, p4, p2);
  const d3 = orientation(p1, p2, p3);
  const d4 = orientation(p1, p2, p4);
  return ((d1 > 0) !== (d2 > 0) || d1 === 0 || d2 === 0) &&
    ((d3 > 0) !== (d4 > 0) || d3 === 0 || d4 === 0);
}

/**
 * CAD style selection: a left-to-right window keeps only paths fully inside,
 * a right-to-left crossing keeps every path the rectangle touches.
 */
export function subpathInBox(
  subpath: Subpath,
  rect: SelectionRect,
  mode: 'window' | 'crossing',
): boolean {
  const points = flattenSubpath(subpath, 0.4).points;
  if (points.length === 0) return false;
  if (mode === 'window') return points.every((point) => inside(rect, point));
  if (points.some((point) => inside(rect, point))) return true;
  const corners: Vec2[] = [
    { x: rect.minX, y: rect.minY },
    { x: rect.maxX, y: rect.minY },
    { x: rect.maxX, y: rect.maxY },
    { x: rect.minX, y: rect.maxY },
  ];
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    for (let edge = 0; edge < 4; edge += 1) {
      const c = corners[edge];
      const d = corners[(edge + 1) % 4];
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}
