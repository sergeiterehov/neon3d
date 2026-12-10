import type { Vec2 } from '../types/project';

export type Pt = Vec2;

/** Intersection parameters of segments a→b and c→d, or null when parallel. */
export function segmentIntersection(
  a: Pt,
  b: Pt,
  c: Pt,
  d: Pt,
): { t: number; u: number } | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qx = c.x - a.x;
  const qy = c.y - a.y;
  const t = (qx * sy - qy * sx) / denom;
  const u = (qx * ry - qy * rx) / denom;
  return { t, u };
}

export function polylineLength(points: Pt[], closed = false): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  if (closed) {
    const first = points[0];
    const last = points[points.length - 1];
    total += Math.hypot(first.x - last.x, first.y - last.y);
  }
  return total;
}

/** Drops points that add nothing: duplicates and near-collinear runs. */
export function simplifyPolyline(points: Pt[], tolerance = 0.05, closed = false): Pt[] {
  const kept: Pt[] = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < tolerance) continue;
    kept.push(point);
  }
  if (kept.length < 3) return kept;
  const result: Pt[] = [kept[0]];
  for (let i = 1; i < kept.length - 1; i += 1) {
    const a = result[result.length - 1];
    const b = kept[i];
    const c = kept[i + 1];
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const base = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    if (Math.abs(cross) / base < tolerance) continue;
    result.push(b);
  }
  const last = kept[kept.length - 1];
  result.push(last);
  if (closed && result.length > 1) {
    const first = result[0];
    const tail = result[result.length - 1];
    if (Math.hypot(tail.x - first.x, tail.y - first.y) < tolerance) result.pop();
  }
  return result;
}

/** Point on a polyline at a distance, with the local tangent. */
export function pointAlongPolyline(
  points: Pt[],
  distance: number,
  closed = false,
): { point: Pt; tangent: Pt; at: number } | null {
  if (points.length < 2) return null;
  const length = polylineLength(points, closed);
  if (length < 1e-9) return null;
  const target = Math.max(0, Math.min(length, distance));
  let travelled = 0;
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment < 1e-9) continue;
    if (travelled + segment >= target) {
      const t = (target - travelled) / segment;
      return {
        point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        tangent: { x: (b.x - a.x) / segment, y: (b.y - a.y) / segment },
        at: target,
      };
    }
    travelled += segment;
  }
  const last = points[closed ? 0 : points.length - 1];
  return { point: { ...last }, tangent: { x: 1, y: 0 }, at: length };
}

/** Inserts a point at the given distance, returning a new polyline. */
export function insertPointAlong(points: Pt[], distance: number, closed = false): Pt[] {
  const hit = pointAlongPolyline(points, distance, closed);
  if (!hit) return points;
  let travelled = 0;
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment < 1e-9) continue;
    if (travelled + segment >= hit.at - 1e-9) {
      return [...points.slice(0, i + 1), hit.point, ...points.slice(i + 1)];
    }
    travelled += segment;
  }
  return points;
}

/**
 * Rotates a closed ring so that it starts at the given distance along it. The
 * result is an open chain that begins and ends at the same point.
 */
export function rotateRing(points: Pt[], distance: number): Pt[] {
  const length = polylineLength(points, true);
  if (length < 1e-9 || points.length < 2) return points;
  const target = ((distance % length) + length) % length;
  let travelled = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment < 1e-9) continue;
    if (travelled + segment >= target - 1e-9) {
      const t = Math.max(0, Math.min(1, (target - travelled) / segment));
      const start = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const result: Pt[] = [start];
      for (let j = 1; j < points.length; j += 1) {
        result.push(points[(i + j) % points.length]);
      }
      result.push({ ...start });
      return result;
    }
    travelled += segment;
  }
  return points;
}

function splitOpenChain(chain: Pt[], cuts: number[]): Pt[][] {
  const result: Pt[][] = [];
  let current: Pt[] = [chain[0]];
  let travelled = 0;
  let next = 0;
  for (let i = 1; i < chain.length; i += 1) {
    const a = chain[i - 1];
    const b = chain[i];
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment < 1e-9) continue;
    while (next < cuts.length && cuts[next] <= travelled + segment + 1e-9) {
      const at = cuts[next];
      next += 1;
      if (at <= travelled + 1e-9) continue;
      const t = (at - travelled) / segment;
      const point = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      current.push(point);
      result.push(current);
      current = [point];
    }
    current.push(b);
    travelled += segment;
  }
  if (current.length >= 2) result.push(current);
  return result;
}

/**
 * Splits a polyline at the given distances. A closed ring is cut at its first
 * split point and then behaves as an open chain, so one cut opens the loop.
 */
export function splitPolyline(points: Pt[], cuts: number[], closed = false): Pt[][] {
  if (points.length < 2) return [points];
  const length = polylineLength(points, closed);
  const unique = [...new Set(cuts.map((cut) => Math.max(0, Math.min(length, cut))))].sort(
    (a, b) => a - b,
  );
  if (!closed) return splitOpenChain(points, unique);
  const inRange = unique.filter((cut) => cut > 0.01 && cut < length - 0.01);
  if (inRange.length === 0) return [points];
  const rotated = rotateRing(points, inRange[0]);
  const total = polylineLength(rotated, false);
  const rest = inRange.slice(1).map((cut) => cut - inRange[0]);
  return splitOpenChain(rotated, rest.filter((cut) => cut > 0.01 && cut < total - 0.01));
}

/**
 * Uniform-grid index of polyline segments: answers "how far is this point" and
 * "which segments may cross this one" without scanning the whole polyline.
 */
export class PolylineGrid {
  private readonly cell: number;
  private readonly buckets = new Map<string, number[]>();
  private readonly points: Pt[];
  private readonly closed: boolean;

  constructor(points: Pt[], closed: boolean, cell = 4) {
    this.points = points;
    this.closed = closed;
    this.cell = Math.max(0.5, cell);
    const count = closed ? points.length : points.length - 1;
    for (let i = 0; i < count; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const minX = Math.floor(Math.min(a.x, b.x) / this.cell);
      const maxX = Math.floor(Math.max(a.x, b.x) / this.cell);
      const minY = Math.floor(Math.min(a.y, b.y) / this.cell);
      const maxY = Math.floor(Math.max(a.y, b.y) / this.cell);
      for (let x = minX; x <= maxX; x += 1) {
        for (let y = minY; y <= maxY; y += 1) {
          const key = `${x}:${y}`;
          const bucket = this.buckets.get(key);
          if (bucket) bucket.push(i);
          else this.buckets.set(key, [i]);
        }
      }
    }
  }

  private segmentDistance(index: number, point: Pt): number {
    const a = this.points[index];
    const b = this.points[(index + 1) % this.points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq < 1e-12) return Math.hypot(point.x - a.x, point.y - a.y);
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq));
    return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
  }

  /** Distance to the polyline, searched in growing rings of cells. */
  distance(point: Pt): number {
    let best = Infinity;
    const cx = Math.floor(point.x / this.cell);
    const cy = Math.floor(point.y / this.cell);
    for (let ring = 0; ring <= 8; ring += 1) {
      for (let x = cx - ring; x <= cx + ring; x += 1) {
        for (let y = cy - ring; y <= cy + ring; y += 1) {
          if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== ring) continue;
          const bucket = this.buckets.get(`${x}:${y}`);
          if (!bucket) continue;
          for (const index of bucket) {
            const d = this.segmentDistance(index, point);
            if (d < best) best = d;
          }
        }
      }
      // A hit inside the ring just searched is final: outer rings cannot be closer.
      if (best <= ring * this.cell) break;
    }
    return best;
  }

  /**
   * True when the polyline passes within `radius` of the point. Unlike `distance`
   * this only looks at the cells that can hold a hit, so a far-away point costs a
   * couple of map lookups instead of a full expanding search.
   */
  within(point: Pt, radius: number): boolean {
    if (!(radius >= 0)) return false;
    const cx = Math.floor(point.x / this.cell);
    const cy = Math.floor(point.y / this.cell);
    const reach = Math.ceil(radius / this.cell);
    for (let ring = 0; ring <= reach; ring += 1) {
      for (let x = cx - ring; x <= cx + ring; x += 1) {
        for (let y = cy - ring; y <= cy + ring; y += 1) {
          if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== ring) continue;
          const bucket = this.buckets.get(`${x}:${y}`);
          if (!bucket) continue;
          for (const index of bucket) {
            if (this.segmentDistance(index, point) <= radius) return true;
          }
        }
      }
    }
    return false;
  }

  /** Segment indices whose grid cells may intersect the given segment. */
  segmentsNear(a: Pt, b: Pt): number[] {
    const minX = Math.floor(Math.min(a.x, b.x) / this.cell);
    const maxX = Math.floor(Math.max(a.x, b.x) / this.cell);
    const minY = Math.floor(Math.min(a.y, b.y) / this.cell);
    const maxY = Math.floor(Math.max(a.y, b.y) / this.cell);
    const seen = new Set<number>();
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const bucket = this.buckets.get(`${x}:${y}`);
        if (!bucket) continue;
        for (const index of bucket) seen.add(index);
      }
    }
    return [...seen];
  }

  /** The polyline itself, for the caller to read segments from. */
  get segmentCount(): number {
    return this.closed ? this.points.length : this.points.length - 1;
  }
}

/** Distances along `subject` where it crosses `other`. */
export function crossDistances(
  subject: Pt[],
  closed: boolean,
  other: Pt[],
  otherClosed: boolean,
): number[] {
  if (subject.length < 2 || other.length < 2) return [];
  const grid = new PolylineGrid(other, otherClosed, 4);
  const result: number[] = [];
  let travelled = 0;
  const count = closed ? subject.length : subject.length - 1;
  for (let i = 0; i < count; i += 1) {
    const a = subject[i];
    const b = subject[(i + 1) % subject.length];
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment < 1e-9) continue;
    for (const index of grid.segmentsNear(a, b)) {
      const c = other[index];
      const d = other[(index + 1) % other.length];
      const hit = segmentIntersection(a, b, c, d);
      if (!hit) continue;
      if (hit.t < -1e-6 || hit.t > 1 + 1e-6 || hit.u < -1e-6 || hit.u > 1 + 1e-6) continue;
      result.push(travelled + Math.max(0, Math.min(1, hit.t)) * segment);
    }
    travelled += segment;
  }
  return result;
}

/** Inserts intermediate points so no segment is longer than `step`. */
export function densify(points: Pt[], step: number): Pt[] {
  if (points.length < 2 || step <= 0) return points;
  const result: Pt[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const parts = Math.ceil(length / step);
    for (let k = 1; k < parts; k += 1) {
      const t = k / parts;
      result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    result.push(b);
  }
  return result;
}

/** Even-odd point-in-polygon test for a closed ring. */
export function pointInRing(points: Pt[], point: Pt): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i];
    const b = points[j];
    if (a.y > point.y !== b.y > point.y) {
      const x = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || 1e-12) + a.x;
      if (point.x < x) inside = !inside;
    }
  }
  return inside;
}

/** Distance from a point to a polyline (closed rings wrap around). */
export function distanceToPolyline(points: Pt[], closed: boolean, point: Pt): number {
  let best = Infinity;
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t =
      lengthSq < 1e-12
        ? 0
        : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq));
    best = Math.min(best, Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t)));
  }
  return best;
}
