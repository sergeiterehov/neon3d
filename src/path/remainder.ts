import type { Subpath, Vec2 } from '../types/project';
import { flattenSubpath, pointAtLength } from './segments';
import { modulo } from './strip';

export interface StripRemainder {
  subpathId: string;
  /** Length of the whole path, mm. */
  length: number;
  /** Distance along the path where the tail starts, mm. */
  from: number;
  /** Length of the tail that does not fill a whole pitch, mm. */
  tail: number;
  /** Centre line of the tail. */
  points: Vec2[];
}

/**
 * The part of a strip that does not fill a whole cut pitch: the tape ends short of
 * the next cut mark there, so it cannot be lit at full brightness.
 * Open paths keep the tail at their end, closed loops wrap it back to the seam.
 */
export function stripRemainder(
  subpath: Subpath,
  pitch: number,
  seamOffset = 0,
  step = 2,
  tolerance = 0.05,
): StripRemainder | null {
  const safePitch = pitch > 0 ? pitch : 1;
  const flat = flattenSubpath(subpath);
  const length = flat.length;
  if (length < 1e-6) return null;
  const sections = Math.floor(length / safePitch + 1e-9);
  const tail = length - sections * safePitch;
  // Within the cut tolerance the length counts as a whole number of pitches.
  const deviation = Math.min(tail, Math.max(0, safePitch - tail));
  if (deviation <= Math.max(0, tolerance)) return null;
  const start = subpath.closed
    ? modulo(seamOffset + sections * safePitch, length)
    : sections * safePitch;
  const points: Vec2[] = [];
  const count = Math.max(2, Math.ceil(tail / Math.max(0.5, step)));
  for (let index = 0; index <= count; index += 1) {
    const along = start + (tail * index) / count;
    const at = subpath.closed ? modulo(along, length) : Math.min(length, along);
    points.push(pointAtLength(flat, at).point);
  }
  return { subpathId: subpath.id, length, from: subpath.closed ? start : sections * safePitch, tail, points };
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Sampled polyline split into the part before and inside a distance range. */
function slicePolyline(ring: Vec2[], cumulative: number[], a: number, b: number): Vec2[] {
  const total = cumulative[cumulative.length - 1];
  const start = Math.max(0, Math.min(total, a));
  const end = Math.max(start, Math.min(total, b));
  const points: Vec2[] = [{ x: 0, y: 0 }];
  const at = (target: number): Vec2 => {
    for (let index = 1; index < ring.length; index += 1) {
      if (cumulative[index] >= target - 1e-9) {
        const span = cumulative[index] - cumulative[index - 1];
        const t = span < 1e-9 ? 0 : (target - cumulative[index - 1]) / span;
        return {
          x: ring[index - 1].x + (ring[index].x - ring[index - 1].x) * t,
          y: ring[index - 1].y + (ring[index].y - ring[index - 1].y) * t,
        };
      }
    }
    return ring[ring.length - 1];
  };
  points[0] = at(start);
  for (let index = 1; index < ring.length; index += 1) {
    if (cumulative[index] > start + 1e-9 && cumulative[index] < end - 1e-9) {
      points.push(ring[index]);
    }
  }
  points.push(at(end));
  return points;
}

/**
 * Split a sampled centre line into the part that fills whole pitches and the
 * remainder tail, so the tail can be drawn dashed.
 */
export function splitRemainderLine(
  points: Vec2[],
  closed: boolean,
  from: number,
  tail: number,
): { solid: Vec2[][]; dashed: Vec2[][] } {
  if (points.length < 2) return { solid: [points], dashed: [] };
  const ring = closed ? [...points, points[0]] : points;
  const cumulative = [0];
  for (let index = 1; index < ring.length; index += 1) {
    cumulative.push(cumulative[index - 1] + distance(ring[index - 1], ring[index]));
  }
  const total = cumulative[cumulative.length - 1];
  if (total < 1e-6) return { solid: [points], dashed: [] };
  const keep = (list: Vec2[][]) => list.filter((line) => line.length >= 2);
  if (!closed) {
    const cut = Math.max(0, Math.min(total, from));
    return {
      solid: keep([slicePolyline(ring, cumulative, 0, cut)]),
      dashed: keep([slicePolyline(ring, cumulative, cut, total)]),
    };
  }
  const wrap = (value: number) => {
    const mod = ((value % total) + total) % total;
    return mod;
  };
  const end = from + tail;
  if (end <= total) {
    return {
      solid: keep([
        slicePolyline(ring, cumulative, 0, from),
        slicePolyline(ring, cumulative, end, total),
      ]),
      dashed: keep([slicePolyline(ring, cumulative, from, end)]),
    };
  }
  return {
    solid: keep([slicePolyline(ring, cumulative, wrap(end), from)]),
    dashed: keep([
      slicePolyline(ring, cumulative, from, total),
      slicePolyline(ring, cumulative, 0, wrap(end)),
    ]),
  };
}

/** Tail of a run polyline that does not fill a whole cut pitch. */
export function runRemainder(
  points: Vec2[],
  closed: boolean,
  pitch: number,
  seamOffset = 0,
  step = 2,
  tolerance = 0.05,
): { from: number; tail: number; points: Vec2[] } | null {
  if (points.length < 2) return null;
  const safePitch = pitch > 0 ? pitch : 1;
  const total = polylineLengthOf(points, closed);
  if (total < 1e-6) return null;
  const sections = Math.floor(total / safePitch + 1e-9);
  const tail = total - sections * safePitch;
  const deviation = Math.min(tail, Math.max(0, safePitch - tail));
  if (deviation <= Math.max(0, tolerance)) return null;
  const start = closed ? modulo(seamOffset + sections * safePitch, total) : sections * safePitch;
  const sampled: Vec2[] = [];
  const count = Math.max(2, Math.ceil(tail / Math.max(0.5, step)));
  for (let index = 0; index <= count; index += 1) {
    const along = start + (tail * index) / count;
    const at = closed ? modulo(along, total) : Math.min(total, along);
    const point = pointOnPolyline(points, at, closed);
    if (point) sampled.push(point);
  }
  if (sampled.length < 2) return null;
  return { from: closed ? start : sections * safePitch, tail, points: sampled };
}

function polylineLengthOf(points: Vec2[], closed: boolean): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += distance(points[index - 1], points[index]);
  }
  if (closed && points.length > 1) total += distance(points[points.length - 1], points[0]);
  return total;
}

function pointOnPolyline(points: Vec2[], at: number, closed: boolean): Vec2 | null {
  if (points.length < 2) return null;
  let travelled = 0;
  const count = closed ? points.length : points.length - 1;
  for (let index = 0; index < count; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const span = distance(a, b);
    if (span < 1e-9) continue;
    if (travelled + span >= at - 1e-9) {
      const t = Math.max(0, Math.min(1, (at - travelled) / span));
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    travelled += span;
  }
  return points[points.length - 1];
}
