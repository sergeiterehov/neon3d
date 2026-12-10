import type { PathNode, Subpath, Vec2 } from '../types/project';

export interface Segment {
  index: number;
  nextIndex: number;
  a: Vec2;
  c1: Vec2;
  c2: Vec2;
  b: Vec2;
  isLine: boolean;
}

export interface DetailedPoint extends Vec2 {
  seg: number;
  t: number;
}

export interface Flattened {
  points: DetailedPoint[];
  nodeLengths: number[];
  length: number;
}

export const EPS = 1e-9;

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function lerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function segmentsOf(subpath: Subpath): Segment[] {
  const nodes = subpath.nodes;
  const n = nodes.length;
  if (n < 2) return [];
  const count = subpath.closed ? n : n - 1;
  const result: Segment[] = [];
  for (let i = 0; i < count; i += 1) {
    const nextIndex = (i + 1) % n;
    const a = nodes[i];
    const b = nodes[nextIndex];
    const c1 = a.out ?? a;
    const c2 = b.in ?? b;
    const isLine =
      (!a.out || dist(a.out, a) < EPS) && (!b.in || dist(b.in, b) < EPS);
    result.push({ index: i, nextIndex, a, c1, c2, b, isLine });
  }
  return result;
}

export function cubicAt(seg: Segment, t: number): Vec2 {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * seg.a.x + b * seg.c1.x + c * seg.c2.x + d * seg.b.x,
    y: a * seg.a.y + b * seg.c1.y + c * seg.c2.y + d * seg.b.y,
  };
}

export function cubicTangent(seg: Segment, t: number): Vec2 {
  const mt = 1 - t;
  const x =
    3 * mt * mt * (seg.c1.x - seg.a.x) +
    6 * mt * t * (seg.c2.x - seg.c1.x) +
    3 * t * t * (seg.b.x - seg.c2.x);
  const y =
    3 * mt * mt * (seg.c1.y - seg.a.y) +
    6 * mt * t * (seg.c2.y - seg.c1.y) +
    3 * t * t * (seg.b.y - seg.c2.y);
  const len = Math.hypot(x, y);
  return len < EPS ? { x: 1, y: 0 } : { x: x / len, y: y / len };
}

export interface CubicSplit {
  point: Vec2;
  left: { a: Vec2; c1: Vec2; c2: Vec2; b: Vec2 };
  right: { a: Vec2; c1: Vec2; c2: Vec2; b: Vec2 };
}

export function splitCubic(seg: Segment, t: number): CubicSplit {
  const p01 = lerp(seg.a, seg.c1, t);
  const p12 = lerp(seg.c1, seg.c2, t);
  const p23 = lerp(seg.c2, seg.b, t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const center = lerp(p012, p123, t);
  return {
    point: center,
    left: { a: seg.a, c1: p01, c2: p012, b: center },
    right: { a: center, c1: p123, c2: p23, b: seg.b },
  };
}

function distanceToChordSq(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 < EPS) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (p.x - px) ** 2 + (p.y - py) ** 2;
}

function flattenCubic(
  seg: Segment,
  t0: number,
  t1: number,
  tolerance: number,
  depth: number,
  out: DetailedPoint[],
): void {
  const toleranceSq = tolerance * tolerance;
  const flat =
    Math.max(
      distanceToChordSq(seg.c1, seg.a, seg.b),
      distanceToChordSq(seg.c2, seg.a, seg.b),
    ) <= toleranceSq;
  if (flat || depth >= 16) {
    const p = t1 >= 1 ? seg.b : cubicAt(seg, t1);
    out.push({ x: p.x, y: p.y, seg: seg.index, t: t1 });
    return;
  }
  const mid = (t0 + t1) / 2;
  const s = splitCubic(seg, 0.5);
  const left: Segment = { ...seg, a: s.left.a, c1: s.left.c1, c2: s.left.c2, b: s.left.b };
  const right: Segment = { ...seg, a: s.right.a, c1: s.right.c1, c2: s.right.c2, b: s.right.b };
  flattenCubic(left, t0, mid, tolerance, depth + 1, out);
  flattenCubic(right, mid, t1, tolerance, depth + 1, out);
}

function flattenCore(subpath: Subpath, tolerance: number): Flattened {
  const nodes = subpath.nodes;
  if (nodes.length === 0) return { points: [], nodeLengths: [], length: 0 };
  const points: DetailedPoint[] = [{ x: nodes[0].x, y: nodes[0].y, seg: -1, t: 0 }];
  const nodeLengths: number[] = [0];
  const segs = segmentsOf(subpath);
  let length = 0;
  for (const seg of segs) {
    const before = points.length;
    if (seg.isLine) {
      points.push({ x: seg.b.x, y: seg.b.y, seg: seg.index, t: 1 });
    } else {
      flattenCubic(seg, 0, 1, tolerance, 0, points);
    }
    for (let i = before; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      length += Math.hypot(b.x - a.x, b.y - a.y);
    }
    nodeLengths.push(length);
  }
  if (subpath.closed && points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (dist(first, last) > EPS) {
      // A closed path always has an explicit last segment, this is a safety net.
      points.push({ x: first.x, y: first.y, seg: segs[segs.length - 1]?.index ?? 0, t: 1 });
      length += dist(last, first);
    }
  }
  return { points, nodeLengths, length };
}

/** A corner replaced by a tangent arc between its two neighbouring segments. */
export interface FilletArc {
  index: number;
  /** Distance from the corner to each tangent point. */
  trim: number;
  radius: number;
  center: Vec2;
  /** Tangent point on the incoming segment. */
  from: Vec2;
  /** Tangent point on the outgoing segment. */
  to: Vec2;
  startAngle: number;
  sweep: number;
}

function segmentTangent(seg: Segment, at: 0 | 1): Vec2 | null {
  if (seg.isLine) {
    const dx = seg.b.x - seg.a.x;
    const dy = seg.b.y - seg.a.y;
    const len = Math.hypot(dx, dy);
    return len < EPS ? null : { x: dx / len, y: dy / len };
  }
  const t = at === 0 ? 0.001 : 0.999;
  const before = cubicAt(seg, Math.max(0, t - 0.001));
  const after = cubicAt(seg, Math.min(1, t + 0.001));
  const dx = after.x - before.x;
  const dy = after.y - before.y;
  const len = Math.hypot(dx, dy);
  if (len < EPS) return null;
  return { x: dx / len, y: dy / len };
}

/**
 * Collect the fillets of a subpath. Each entry trims `trim` mm off both adjacent
 * segments and joins them with a circular arc of `radius` tangent to both.
 */
export function filletArcs(
  subpath: Subpath,
  nodeLengths: number[],
  total: number,
): FilletArc[] {
  const nodes = subpath.nodes;
  const n = nodes.length;
  if (n < 3) return [];
  const segs = segmentsOf(subpath);
  if (!segs.length) return [];
  const lengthAt = (index: number): number =>
    index >= 0 && index < nodeLengths.length ? nodeLengths[index] : total;
  const result: FilletArc[] = [];
  for (let i = 0; i < n; i += 1) {
    const node = nodes[i];
    if (node.kind !== 'fillet') continue;
    if (!subpath.closed && (i === 0 || i === n - 1)) continue;
    const radius = node.fillet ?? 0;
    if (!(radius > 0)) continue;
    const prevSeg = segs[(i - 1 + n) % n];
    const nextSeg = segs[i % n];
    if (!prevSeg || !nextSeg) continue;
    const tin = segmentTangent(prevSeg, 1);
    const tout = segmentTangent(nextSeg, 0);
    if (!tin || !tout) continue;
    const din = { x: -tin.x, y: -tin.y };
    const dout = tout;
    const dot = Math.max(-1, Math.min(1, din.x * dout.x + din.y * dout.y));
    const angle = Math.acos(dot);
    // Straight or folded back corners cannot take a tangent arc.
    if (angle < 0.02 || angle > Math.PI - 0.02) continue;
    const prevLen = i === 0 ? total - lengthAt(n - 1) : lengthAt(i) - lengthAt(i - 1);
    const nextLen = i === n - 1 ? total - lengthAt(n - 1) : lengthAt(i + 1) - lengthAt(i);
    const limit = 0.45 * Math.min(prevLen, nextLen);
    if (!(limit > EPS)) continue;
    const wanted = radius / Math.tan(angle / 2);
    const trim = Math.min(wanted, limit);
    if (!(trim > EPS)) continue;
    const effective = trim * Math.tan(angle / 2);
    const bisector = { x: din.x + dout.x, y: din.y + dout.y };
    const bisectorLen = Math.hypot(bisector.x, bisector.y);
    if (bisectorLen < EPS) continue;
    const center = {
      x: node.x + (bisector.x / bisectorLen) * (effective / Math.sin(angle / 2)),
      y: node.y + (bisector.y / bisectorLen) * (effective / Math.sin(angle / 2)),
    };
    const from = { x: node.x + din.x * trim, y: node.y + din.y * trim };
    const to = { x: node.x + dout.x * trim, y: node.y + dout.y * trim };
    const startAngle = Math.atan2(from.y - center.y, from.x - center.x);
    const endAngle = Math.atan2(to.y - center.y, to.x - center.x);
    let sweep = endAngle - startAngle;
    while (sweep > Math.PI) sweep -= Math.PI * 2;
    while (sweep < -Math.PI) sweep += Math.PI * 2;
    result.push({ index: i, trim, radius: effective, center, from, to, startAngle, sweep });
  }
  return result;
}

function arcPoints(arc: FilletArc): DetailedPoint[] {
  const steps = Math.max(2, Math.ceil(Math.abs(arc.sweep) / 0.12));
  const points: DetailedPoint[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const angle = arc.startAngle + (arc.sweep * step) / steps;
    points.push({
      x: arc.center.x + Math.cos(angle) * arc.radius,
      y: arc.center.y + Math.sin(angle) * arc.radius,
      seg: -1,
      t: 0,
    });
  }
  return points;
}

interface LengthTable {
  lengths: number[];
  total: number;
}

function lengthTable(points: DetailedPoint[]): LengthTable {
  const lengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    lengths.push(total);
  }
  return { lengths, total };
}

function basePointAt(
  points: DetailedPoint[],
  table: LengthTable,
  distance: number,
): DetailedPoint {
  const target = Math.max(0, Math.min(distance, table.total));
  let index = 1;
  while (index < points.length - 1 && table.lengths[index] < target) index += 1;
  const a = points[index - 1];
  const b = points[index];
  const span = table.lengths[index] - table.lengths[index - 1];
  const t = span < EPS ? 0 : (target - table.lengths[index - 1]) / span;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    seg: t >= 0.999 ? b.seg : a.seg,
    t: a.t + (b.t - a.t) * t,
  };
}

/** Append the part of the base polyline between two arc lengths. */
function emitRange(
  out: DetailedPoint[],
  points: DetailedPoint[],
  table: LengthTable,
  fromLength: number,
  toLength: number,
  includeFirst: boolean,
): void {
  if (toLength < fromLength) return;
  const first = basePointAt(points, table, fromLength);
  if (!includeFirst) out.push(first);
  for (let i = 0; i < points.length; i += 1) {
    const at = table.lengths[i];
    if (at > fromLength + EPS && at < toLength - EPS) out.push(points[i]);
  }
  out.push(basePointAt(points, table, toLength));
}

function spliceFillets(
  subpath: Subpath,
  base: Flattened,
  arcs: FilletArc[],
): Flattened {
  const n = subpath.nodes.length;
  const byIndex = new Map(arcs.map((arc) => [arc.index, arc]));
  const table = lengthTable(base.points);
  const lengthAt = (index: number): number =>
    index >= 0 && index < base.nodeLengths.length ? base.nodeLengths[index] : table.total;
  const out: DetailedPoint[] = [];
  const boundary = new Array<number>(n).fill(0);
  const first = byIndex.get(0);
  const startLength = subpath.closed && first ? lengthAt(0) + first.trim : lengthAt(0);
  emitRange(out, base.points, table, startLength, startLength, true);
  let position = startLength;
  const endLength = subpath.closed && first ? table.total - first.trim : table.total;
  for (let i = 1; i < n; i += 1) {
    const arc = byIndex.get(i);
    if (!arc) {
      emitRange(out, base.points, table, position, lengthAt(i), false);
      boundary[i] = out.length - 1;
      position = lengthAt(i);
      continue;
    }
    emitRange(out, base.points, table, position, lengthAt(i) - arc.trim, false);
    const points = arcPoints(arc);
    const startIndex = out.length;
    out.push(...points);
    boundary[i] = startIndex + Math.floor(points.length / 2);
    position = lengthAt(i) + arc.trim;
  }
  emitRange(out, base.points, table, position, endLength, false);
  if (subpath.closed) {
    if (first) {
      const points = arcPoints(first);
      const startIndex = out.length;
      out.push(...points);
      boundary[0] = startIndex + Math.floor(points.length / 2);
    } else {
      boundary[0] = 0;
    }
  } else {
    boundary[0] = 0;
  }

  const final = lengthTable(out);
  const nodeLengths = boundary.map((index) => final.lengths[Math.max(0, Math.min(index, final.lengths.length - 1))]);
  return { points: out, nodeLengths, length: final.total };
}

/** Tangent arc the fillet node at `nodeIndex` turns into, or null when it has none. */
export function filletArcAt(
  subpath: Subpath,
  nodeIndex: number,
  tolerance = 0.02,
): FilletArc | null {
  if (subpath.nodes.length < 3) return null;
  const base = flattenCore(subpath, tolerance);
  return (
    filletArcs(subpath, base.nodeLengths, base.length).find((arc) => arc.index === nodeIndex) ??
    null
  );
}

export function flattenSubpath(subpath: Subpath, tolerance = 0.02): Flattened {
  const base = flattenCore(subpath, tolerance);
  if (subpath.nodes.length < 3) return base;
  const arcs = filletArcs(subpath, base.nodeLengths, base.length);
  if (!arcs.length) return base;
  return spliceFillets(subpath, base, arcs);
}

export interface PointAtLength {
  point: Vec2;
  tangent: Vec2;
  seg: number;
  t: number;
}

export function pointAtLength(flat: Flattened, distance: number): PointAtLength {
  const points = flat.points;
  if (points.length === 0) {
    return { point: { x: 0, y: 0 }, tangent: { x: 1, y: 0 }, seg: -1, t: 0 };
  }
  if (points.length === 1) {
    return { point: { x: points[0].x, y: points[0].y }, tangent: { x: 1, y: 0 }, seg: 0, t: 0 };
  }
  let remaining = Math.max(0, Math.min(distance, flat.length));
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const segmentLength = Math.hypot(b.x - a.x, b.y - a.y);
    if (segmentLength < EPS) continue;
    if (remaining <= segmentLength) {
      const t = remaining / segmentLength;
      const tx = (b.x - a.x) / segmentLength;
      const ty = (b.y - a.y) / segmentLength;
      return {
        point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        tangent: { x: tx, y: ty },
        seg: b.seg,
        t: a.t + (b.t - a.t) * t,
      };
    }
    remaining -= segmentLength;
  }
  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  const len = dist(prev, last) || 1;
  return {
    point: { x: last.x, y: last.y },
    tangent: { x: (last.x - prev.x) / len, y: (last.y - prev.y) / len },
    seg: last.seg,
    t: last.t,
  };
}

export interface NearestResult {
  distance: number;
  point: Vec2;
  at: number;
  seg: number;
  t: number;
  flatIndex: number;
}

export function nearestOnSubpath(subpath: Subpath, p: Vec2, tolerance = 0.02): NearestResult | null {
  const flat = flattenSubpath(subpath, tolerance);
  const points = flat.points;
  if (points.length === 0) return null;
  if (points.length === 1) {
    return {
      distance: dist(points[0], p),
      point: { x: points[0].x, y: points[0].y },
      at: 0,
      seg: 0,
      t: 0,
      flatIndex: 0,
    };
  }
  let best: NearestResult | null = null;
  let acc = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const segmentLength = Math.sqrt(l2);
    let t = 0;
    if (l2 > EPS) {
      t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    }
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const d = Math.hypot(p.x - px, p.y - py);
    if (!best || d < best.distance) {
      best = {
        distance: d,
        point: { x: px, y: py },
        at: acc + segmentLength * t,
        seg: b.seg,
        t: a.t + (b.t - a.t) * t,
        flatIndex: i,
      };
    }
    acc += segmentLength;
  }
  return best;
}

export interface BendInfo {
  nodeIndex: number;
  at: number;
  angle: number;
  point: Vec2;
}

export function bendPositions(subpath: Subpath): BendInfo[] {
  const nodes = subpath.nodes;
  if (nodes.length < 3) return [];
  const flat = flattenSubpath(subpath);
  const result: BendInfo[] = [];
  const start = subpath.closed ? 0 : 1;
  const end = subpath.closed ? nodes.length : nodes.length - 1;
  for (let i = start; i < end; i += 1) {
    const prevIndex = (i - 1 + nodes.length) % nodes.length;
    const nextIndex = (i + 1) % nodes.length;
    const node = nodes[i];
    const prev = nodes[prevIndex];
    const next = nodes[nextIndex];
    const inDir =
      node.in && dist(node.in, node) > EPS
        ? { x: node.x - node.in.x, y: node.y - node.in.y }
        : { x: node.x - prev.x, y: node.y - prev.y };
    const outDir =
      node.out && dist(node.out, node) > EPS
        ? { x: node.out.x - node.x, y: node.out.y - node.y }
        : { x: next.x - node.x, y: next.y - node.y };
    const l1 = Math.hypot(inDir.x, inDir.y);
    const l2 = Math.hypot(outDir.x, outDir.y);
    if (l1 < EPS || l2 < EPS) continue;
    const dot = Math.max(-1, Math.min(1, (inDir.x * outDir.x + inDir.y * outDir.y) / (l1 * l2)));
    const angle = (Math.acos(dot) * 180) / Math.PI;
    if (angle < 1) continue;
    const at =
      i === 0
        ? 0
        : i < flat.nodeLengths.length
          ? flat.nodeLengths[i]
          : flat.length;
    result.push({ nodeIndex: i, at, angle, point: { x: node.x, y: node.y } });
  }
  return result;
}

export function subpathBounds(subpath: Subpath): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of subpath.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x);
    maxY = Math.max(maxY, n.y);
    if (n.in) {
      minX = Math.min(minX, n.in.x);
      minY = Math.min(minY, n.in.y);
      maxX = Math.max(maxX, n.in.x);
      maxY = Math.max(maxY, n.in.y);
    }
    if (n.out) {
      minX = Math.min(minX, n.out.x);
      minY = Math.min(minY, n.out.y);
      maxX = Math.max(maxX, n.out.x);
      maxY = Math.max(maxY, n.out.y);
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

export function boundsOfSubpaths(subpaths: Subpath[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let result: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
  for (const subpath of subpaths) {
    if (subpath.nodes.length === 0) continue;
    const b = subpathBounds(subpath);
    if (!result) result = { ...b };
    else {
      result.minX = Math.min(result.minX, b.minX);
      result.minY = Math.min(result.minY, b.minY);
      result.maxX = Math.max(result.maxX, b.maxX);
      result.maxY = Math.max(result.maxY, b.maxY);
    }
  }
  return result;
}

export function totalLength(subpaths: Subpath[]): number {
  return subpaths.reduce((sum, sp) => sum + flattenSubpath(sp).length, 0);
}

/** Move a node and its handles by the given delta. */
export function moveNode(node: PathNode, x: number, y: number): PathNode {
  const dx = x - node.x;
  const dy = y - node.y;
  return {
    ...node,
    x,
    y,
    in: node.in ? { x: node.in.x + dx, y: node.in.y + dy } : undefined,
    out: node.out ? { x: node.out.x + dx, y: node.out.y + dy } : undefined,
  };
}

/** Direction that changes the path length most effectively when the node moves. */
export function fitDirection(subpath: Subpath, nodeIndex: number): Vec2 {
  const nodes = subpath.nodes;
  const n = nodes.length;
  if (!subpath.closed && nodeIndex === 0 && n > 1) {
    const p = nodes[0];
    const next = nodes[1];
    const l = dist(p, next) || 1;
    return { x: (p.x - next.x) / l, y: (p.y - next.y) / l };
  }
  if (!subpath.closed && nodeIndex === n - 1 && n > 1) {
    const p = nodes[n - 1];
    const prev = nodes[n - 2];
    const l = dist(p, prev) || 1;
    return { x: (p.x - prev.x) / l, y: (p.y - prev.y) / l };
  }
  if (n < 2) return { x: 1, y: 0 };
  const prev = nodes[(nodeIndex - 1 + n) % n];
  const node = nodes[nodeIndex];
  const next = nodes[(nodeIndex + 1) % n];
  let d1 = { x: node.x - prev.x, y: node.y - prev.y };
  let d2 = { x: next.x - node.x, y: next.y - node.y };
  if (node.in && dist(node.in, node) > EPS) {
    d1 = { x: node.x - node.in.x, y: node.y - node.in.y };
  }
  if (node.out && dist(node.out, node) > EPS) {
    d2 = { x: node.out.x - node.x, y: node.out.y - node.y };
  }
  const l1 = Math.hypot(d1.x, d1.y) || 1;
  const l2 = Math.hypot(d2.x, d2.y) || 1;
  const sx = d1.x / l1 + d2.x / l2;
  const sy = d1.y / l1 + d2.y / l2;
  const sl = Math.hypot(sx, sy);
  if (sl < 0.2) {
    return { x: d1.x / l1, y: d1.y / l1 };
  }
  return { x: sx / sl, y: sy / sl };
}
