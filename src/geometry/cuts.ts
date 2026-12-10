import type {
  CutJointSettings,
  CutSeamSettings,
  CutSettings,
  FrameSettings,
  ProjectDoc,
  Vec2,
} from '../types/project';
import { buildBaseFaces, buildChannelFaces, channelWidthFor } from './baseArea';
import {
  areaOfFaces,
  differenceFaces,
  differenceRings,
  insetFaces,
  intersectFaces,
  offsetRings,
  orientRings,
  ringArea,
  unionRings,
  type FacePoly,
} from './clipper';
import type { BuildRequest } from './types';
import type { BuildHole } from '../types/project';

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CutCellPlan {
  id: string;
  label: string;
  polygon: Vec2[];
  centroid: Vec2;
}

export interface JointPlacement {
  cutId: string;
  /** Index of the base seam this fastening belongs to. */
  seam: number;
  mode: 'pins' | 'screws';
  center: Vec2;
  angle: number;
  length: number;
  width: number;
  thickness: number;
  /** Points for base holes and plate pins/screws, in world XY. */
  points: Vec2[];
  settings: CutJointSettings;
}

export interface DovetailPlacement {
  cutId: string;
  /** Index of the base seam this tab belongs to. */
  seam: number;
  /** Tab polygon on the male piece; the female cell gets it cut out. */
  polygon: Vec2[];
  center: Vec2;
  /** Glue gap the piece outlines are offset by, mm. */
  clearance: number;
  /** Effective position inside its seam (0..1); may differ from the requested one. */
  position: number;
  /** Position asked for in the settings. */
  requested: number;
  /** Settings actually used — a tab shrinks when the requested one does not fit. */
  settings: CutSeamSettings;
}

export interface FrameCutSegment {
  a: Vec2;
  b: Vec2;
  /** Cut made to keep a frame segment bridging the base seam. */
  bridge: boolean;
}

/** One plate seam: a run of material along a cut. */
export interface SeamPlacement {
  cutId: string;
  /** Index of the run along the cut, starting at its `a` end. */
  index: number;
  /** Middle of the run, world XY. */
  center: Vec2;
  /** Cut direction, radians. */
  angle: number;
  /** Run length along the cut, mm. */
  length: number;
  /** Where the run starts and ends along `a → b`, as fractions of the cut. */
  start: number;
  end: number;
  hasTab: boolean;
  hasJoint: boolean;
}

export interface CutPlan {
  bounds: Bounds;
  cells: CutCellPlan[];
  joints: JointPlacement[];
  dovetails: DovetailPlacement[];
  /** Cuts used to split the frame separately from the base. */
  frameCuts: FrameCutSegment[];
  /** True when at least one cut keeps a frame segment as the fastener. */
  frameBridge: boolean;
  /** Cuts whose seams were all merged away: they separate no pieces. */
  inactiveCuts: string[];
  /** Every plate seam of every cut, placed or not. */
  seams: SeamPlacement[];
  /** How far each cut really runs: to the work area edge or to the cut it meets. */
  extents: { cutId: string; a: Vec2; b: Vec2 }[];
  /** Frame ring used by the planner, kept for the seam auto-fit. */
  frameRing: FacePoly[];
  /** Glue gap left between the pieces on both sides of every cut, mm. */
  gap: number;
  warnings: string[];
}

export function boundsOfFaces(faces: FacePoly[], pad = 0): Bounds | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const face of faces) {
    for (const point of face.outer) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function pointInPolygon(point: Vec2, polygon: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const crosses =
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || 1e-12) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function pointInFaces(faces: FacePoly[], point: Vec2): boolean {
  for (const face of faces) {
    if (!pointInPolygon(point, face.outer)) continue;
    if (face.holes.some((hole) => hole.length > 2 && pointInPolygon(point, hole))) continue;
    return true;
  }
  return false;
}

function signedArea(polygon: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function clipHalfPlane(polygon: Vec2[], a: Vec2, b: Vec2, keepPositive: boolean): Vec2[] {
  const out: Vec2[] = [];
  const side = (p: Vec2): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  for (let i = 0; i < polygon.length; i += 1) {
    const p = polygon[i];
    const q = polygon[(i + 1) % polygon.length];
    const sp = side(p);
    const sq = side(q);
    const pin = keepPositive ? sp >= -1e-9 : sp <= 1e-9;
    const qin = keepPositive ? sq >= -1e-9 : sq <= 1e-9;
    if (pin) out.push(p);
    if (pin !== qin) {
      const t = sp / (sp - sq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return out;
}

export function splitPolygon(polygon: Vec2[], a: Vec2, b: Vec2): [Vec2[], Vec2[]] {
  const left = clipHalfPlane(polygon, a, b, true);
  const right = clipHalfPlane(polygon, a, b, false);
  return [left, right];
}

/** Bounds of the dashed work area rectangle, centred on the origin. */
export function workAreaBounds(workArea: { width: number; height: number }): Bounds {
  const halfWidth = Math.max(0.5, workArea.width / 2);
  const halfHeight = Math.max(0.5, workArea.height / 2);
  return { minX: -halfWidth, minY: -halfHeight, maxX: halfWidth, maxY: halfHeight };
}

function ringOfBounds(bounds: Bounds): Vec2[] {
  return [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ];
}

/** How far a cut really runs: it ends at the work area edge or at another cut. */
export function cutExtent(
  cut: { a: Vec2; b: Vec2 },
  others: { a: Vec2; b: Vec2 }[],
  bounds: Bounds,
): { a: Vec2; b: Vec2 } {
  return trimCutToNetwork(ringOfBounds(bounds), others, cut.a, cut.b);
}

/** Length of the part of `a → b` that lies inside `polygon`. */
function insideLength(a: Vec2, b: Vec2, polygon: Vec2[]): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const total = Math.hypot(dx, dy);
  if (total < 1e-6) return 0;
  let minX = +Infinity;
  let maxX = -Infinity;
  let minY = +Infinity;
  let maxY = -Infinity;
  for (const point of polygon) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  if (
    Math.max(a.x, b.x) < minX ||
    Math.min(a.x, b.x) > maxX ||
    Math.max(a.y, b.y) < minY ||
    Math.min(a.y, b.y) > maxY
  ) {
    return 0;
  }
  const step = Math.max(0.5, Math.min(1, total / 512));
  const count = Math.max(1, Math.ceil(total / step));
  const dt = total / count;
  let sum = 0;
  for (let index = 0; index < count; index += 1) {
    const along = (index + 0.5) * dt;
    const point = { x: a.x + (dx * along) / total, y: a.y + (dy * along) / total };
    if (pointInPolygon(point, polygon)) sum += dt;
  }
  return sum;
}

function distanceToSegment(point: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq < 1e-12
      ? 0
      : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq));
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

/** Closest distance between two segments. */
function segmentDistance(p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): number {
  const hit = segmentIntersection(p1, p2, q1, q2);
  if (hit && hit.t >= 0 && hit.t <= 1 && hit.u >= 0 && hit.u <= 1) return 0;
  return Math.min(
    distanceToSegment(p1, q1, q2),
    distanceToSegment(p2, q1, q2),
    distanceToSegment(q1, p1, p2),
    distanceToSegment(q2, p1, p2),
  );
}

/**
 * Order cuts so a cut that ends on another one is applied after it: otherwise it would
 * separate the pieces behind its end as if it ran through them.
 */
function cutOrder(extents: { a: Vec2; b: Vec2 }[]): number[] {
  const depends = extents.map((extent, index) => {
    const found: number[] = [];
    extents.forEach((other, otherIndex) => {
      if (otherIndex === index) return;
      const endsOnOther =
        distanceToSegment(extent.a, other.a, other.b) < 0.75 ||
        distanceToSegment(extent.b, other.a, other.b) < 0.75;
      if (endsOnOther) found.push(otherIndex);
    });
    return found;
  });
  const order: number[] = [];
  const state = extents.map(() => 0);
  const visit = (index: number) => {
    if (state[index] !== 0) return;
    state[index] = 1;
    for (const dependency of depends[index]) visit(dependency);
    state[index] = 2;
    order.push(index);
  };
  for (let index = 0; index < extents.length; index += 1) visit(index);
  return order;
}

/** True when another cut passes through `polygon`, which would split the fastening. */
function cutCrosses(
  polygon: Vec2[],
  cuts: { a: Vec2; b: Vec2 }[],
  margin = 1.5,
): boolean {
  for (const cut of cuts) {
    for (let index = 0; index < polygon.length; index += 1) {
      const edgeStart = polygon[index];
      const edgeEnd = polygon[(index + 1) % polygon.length];
      if (segmentDistance(edgeStart, edgeEnd, cut.a, cut.b) < margin) return true;
    }
  }
  return false;
}

export function buildCutCells(
  bounds: Bounds,
  cuts: { a: Vec2; b: Vec2 }[],
  cutBounds: Bounds = bounds,
): Vec2[][] {
  const extents = cuts.map((cut, index) =>
    cutExtent(cut, cuts.filter((_, other) => other !== index), cutBounds),
  );
  let cells: Vec2[][] = [ringOfBounds(bounds)];
  cutOrder(extents).forEach((index) => {
    const extent = extents[index];
    const next: Vec2[][] = [];
    for (const cell of cells) {
      // Only the cells the cut really passes through are separated by it; behind its
      // ends the cut is not there at all.
      if (insideLength(extent.a, extent.b, cell) < 0.5) {
        next.push(cell);
        continue;
      }
      const [left, right] = splitPolygon(cell, extent.a, extent.b);
      const leftArea = left.length >= 3 ? Math.abs(signedArea(left)) : 0;
      const rightArea = right.length >= 3 ? Math.abs(signedArea(right)) : 0;
      if (leftArea > 0.5 && rightArea > 0.5) {
        next.push(left, right);
      } else {
        next.push(cell);
      }
    }
    cells = next;
  });
  return cells.filter((cell) => cell.length >= 3 && Math.abs(signedArea(cell)) > 1);
}

function cellArea(polygon: Vec2[]): number {
  return Math.abs(signedArea(polygon));
}

/** Material of one cell: the cell clipped to the base. */
function cellMaterial(polygon: Vec2[], baseFaces: FacePoly[]): FacePoly[] {
  return intersectFaces([{ outer: polygon, holes: [] }], baseFaces);
}

/** A piece nobody can print: its material is thinner than `minWidth` everywhere. */
function isSliver(material: FacePoly[], minWidth: number): boolean {
  if (material.length === 0) return false;
  if (areaOfFaces(material) < 1) return false;
  return areaOfFaces(insetFaces(material, minWidth / 2)) < 1;
}

/** Cells that share an edge with the polygon (probed just across each edge). */
function adjacentCells(polygon: Vec2[], cells: Vec2[][]): number[] {
  const found = new Set<number>();
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) continue;
    const nx = dy / length;
    const ny = -dx / length;
    const probes = [0.25, 0.5, 0.75].flatMap((t) => {
      const x = a.x + dx * t;
      const y = a.y + dy * t;
      return [
        { x: x + nx * 0.4, y: y + ny * 0.4 },
        { x: x - nx * 0.4, y: y - ny * 0.4 },
      ];
    });
    for (let j = 0; j < cells.length; j += 1) {
      if (found.has(j)) continue;
      if (probes.some((probe) => pointInPolygon(probe, cells[j]))) found.add(j);
    }
  }
  return [...found];
}

/**
 * Merge pieces too small to print into their smallest neighbour, so a cut that
 * grazes the plate does not leave a sliver behind.
 */
function mergeSliverCells(
  cells: Vec2[][],
  baseFaces: FacePoly[],
  minWidth: number,
): Vec2[][] {
  if (minWidth <= 0 || cells.length < 2) return cells;
  let result = cells.map((polygon) => [...polygon]);
  // Every pass merges one sliver, so the cell count strictly drops.
  for (let guard = 0; guard < 64 && result.length > 1; guard += 1) {
    const material = result.map((polygon) => cellMaterial(polygon, baseFaces));
    const sliver = material.map((faces) => isSliver(faces, minWidth));
    let victim = -1;
    let victimArea = Number.POSITIVE_INFINITY;
    let target = -1;
    for (let index = 0; index < result.length; index += 1) {
      if (!sliver[index]) continue;
      const area = areaOfFaces(material[index]);
      if (area >= victimArea) continue;
      const neighbours = adjacentCells(result[index], result).filter(
        (other) => other !== index && material[other].length > 0,
      );
      if (neighbours.length === 0) continue;
      // Merge into a piece that is not a sliver itself: two slivers would just
      // form another thin strip along the same cut.
      const solid = neighbours.filter((other) => !sliver[other]);
      const pool = solid.length > 0 ? solid : neighbours;
      let best = pool[0];
      for (const other of pool) {
        if (areaOfFaces(material[other]) < areaOfFaces(material[best])) best = other;
      }
      victim = index;
      victimArea = area;
      target = best;
    }
    if (victim < 0 || target < 0) break;
    const merged = unionRings(orientRings([result[victim], result[target]]));
    if (merged.length === 0) break;
    const outer = merged.reduce((largest, face) =>
      cellArea(face.outer) > cellArea(largest.outer) ? face : largest,
    ).outer;
    result = result
      .map((polygon, index) => (index === target ? outer : polygon))
      .filter((_, index) => index !== victim);
  }
  return result;
}

/** True when the two sides of a cut at `center` belong to different pieces. */
function separatesCells(
  center: Vec2,
  angle: number,
  cells: CutCellPlan[],
): boolean {
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const cellAt = (point: Vec2) =>
    cells.findIndex((cell) => pointInPolygon(point, cell.polygon));
  const before = cellAt({ x: center.x + nx * 2.5, y: center.y + ny * 2.5 });
  const after = cellAt({ x: center.x - nx * 2.5, y: center.y - ny * 2.5 });
  return before >= 0 && after >= 0 && before !== after;
}

/** True when a point lies on the cut line. */
function onLine(point: Vec2, a: Vec2, b: Vec2): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return false;
  return Math.abs((point.x - a.x) * dy - (point.y - a.y) * dx) / length < 0.05;
}

/** Cuts that still form an edge between two cells. */
function inactiveCuts(
  cuts: { id: string; a: Vec2; b: Vec2 }[],
  cells: CutCellPlan[],
): string[] {
  return cuts
    .filter((cut) => {
      const onEdge = cells.some((cell) =>
        cell.polygon.some((point, index) => {
          const next = cell.polygon[(index + 1) % cell.polygon.length];
          return onLine(point, cut.a, cut.b) && onLine(next, cut.a, cut.b);
        }),
      );
      return !onEdge;
    })
    .map((cut) => cut.id);
}

export function cellCentroid(polygon: Vec2[]): Vec2 {
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    x += (a.x + b.x) * cross;
    y += (a.y + b.y) * cross;
  }
  if (Math.abs(area) < 1e-9) {
    const count = polygon.length || 1;
    return {
      x: polygon.reduce((sum, point) => sum + point.x, 0) / count,
      y: polygon.reduce((sum, point) => sum + point.y, 0) / count,
    };
  }
  return { x: x / (3 * area), y: y / (3 * area) };
}

export function labelCells(cells: Vec2[][]): CutCellPlan[] {
  const enriched = cells.map((polygon) => ({ polygon, centroid: cellCentroid(polygon) }));
  enriched.sort((a, b) => {
    if (Math.abs(a.centroid.y - b.centroid.y) > 1e-6) return b.centroid.y - a.centroid.y;
    return a.centroid.x - b.centroid.x;
  });
  return enriched.map((cell, index) => ({
    id: `cell-${index + 1}`,
    label: `${String.fromCharCode(65 + Math.floor(index / 9))}${(index % 9) + 1}`,
    polygon: cell.polygon,
    centroid: cell.centroid,
  }));
}

export function autoCutLines(bounds: Bounds, printer: CutSettings['printer']): { a: Vec2; b: Vec2 }[] {
  const usableX = Math.max(40, printer.bedX - printer.margin * 2);
  const usableY = Math.max(40, printer.bedY - printer.margin * 2);
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const nx = Math.max(1, Math.ceil(width / usableX));
  const ny = Math.max(1, Math.ceil(height / usableY));
  const pad = 10;
  const lines: { a: Vec2; b: Vec2 }[] = [];
  for (let i = 1; i < nx; i += 1) {
    const x = bounds.minX + (width * i) / nx;
    lines.push({
      a: { x, y: bounds.minY - pad },
      b: { x, y: bounds.maxY + pad },
    });
  }
  for (let j = 1; j < ny; j += 1) {
    const y = bounds.minY + (height * j) / ny;
    lines.push({
      a: { x: bounds.minX - pad, y },
      b: { x: bounds.maxX + pad, y },
    });
  }
  return lines;
}

export function extendLine(a: Vec2, b: Vec2, bounds: Bounds): { a: Vec2; b: Vec2 } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return { a, b };
  const ts: number[] = [];
  if (Math.abs(dx) > 1e-9) {
    ts.push((bounds.minX - a.x) / dx, (bounds.maxX - a.x) / dx);
  }
  if (Math.abs(dy) > 1e-9) {
    ts.push((bounds.minY - a.y) / dy, (bounds.maxY - a.y) / dy);
  }
  const inBounds = ts.filter((t) => {
    const x = a.x + dx * t;
    const y = a.y + dy * t;
    return (
      x >= bounds.minX - 1e-6 &&
      x <= bounds.maxX + 1e-6 &&
      y >= bounds.minY - 1e-6 &&
      y <= bounds.maxY + 1e-6
    );
  });
  if (inBounds.length < 2) return { a, b };
  const t0 = Math.min(...inBounds);
  const t1 = Math.max(...inBounds);
  return {
    a: { x: a.x + dx * t0, y: a.y + dy * t0 },
    b: { x: a.x + dx * t1, y: a.y + dy * t1 },
  };
}

function distanceToHoles(point: Vec2, holes: BuildHole[], radius: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const hole of holes) {
    best = Math.min(best, Math.hypot(point.x - hole.x, point.y - hole.y) - radius);
  }
  return best;
}

function isSolidPoint(
  point: Vec2,
  baseFaces: FacePoly[],
  channelFaces: FacePoly[],
  holes: BuildHole[],
  holeRadius: number,
  frameRing: FacePoly[],
  margin: number,
  probeRadius = 0,
): boolean {
  const probes: Vec2[] = [point];
  if (probeRadius > 0) {
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2;
      probes.push({
        x: point.x + Math.cos(angle) * probeRadius,
        y: point.y + Math.sin(angle) * probeRadius,
      });
    }
  }
  for (const probe of probes) {
    if (!pointInFaces(baseFaces, probe)) return false;
    if (pointInFaces(channelFaces, probe)) return false;
    if (frameRing.length > 0 && pointInFaces(frameRing, probe)) return false;
  }
  if (holes.length > 0 && distanceToHoles(point, holes, holeRadius) < margin + probeRadius) {
    return false;
  }
  return true;
}

function baseIntervals(
  a: Vec2,
  b: Vec2,
  baseFaces: FacePoly[],
  step = 0.5,
): { start: number; end: number }[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const total = Math.hypot(dx, dy);
  if (total < 1) return [];
  const ux = dx / total;
  const uy = dy / total;
  const insideAt = (t: number) => pointInFaces(baseFaces, { x: a.x + ux * t, y: a.y + uy * t });
  /** Bisect between two samples with different states; returns the flip point. */
  const refine = (low: number, high: number): number => {
    let lo = low;
    let hi = high;
    const loInside = insideAt(lo);
    for (let stepCount = 0; stepCount < 12; stepCount += 1) {
      const mid = (lo + hi) / 2;
      if (insideAt(mid) === loInside) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const intervals: { start: number; end: number }[] = [];
  let start: number | null = null;
  let previous: number | null = null;
  const count = Math.ceil(total / step);
  for (let index = 0; index <= count; index += 1) {
    const t = Math.min(total, index * step);
    const inside = insideAt(t);
    if (inside && start === null) {
      start = previous === null ? t : refine(previous, t);
    }
    if (!inside && start !== null) {
      intervals.push({ start, end: refine(t, previous ?? t) });
      start = null;
    }
    previous = t;
  }
  if (start !== null) intervals.push({ start, end: total });
  return intervals.filter((interval) => interval.end - interval.start > 2);
}

function plateCorners(center: Vec2, angle: number, length: number, width: number): Vec2[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const halfLength = length / 2;
  const halfWidth = width / 2;
  return [
    { x: center.x - cos * halfLength + sin * halfWidth, y: center.y - sin * halfLength - cos * halfWidth },
    { x: center.x + cos * halfLength + sin * halfWidth, y: center.y + sin * halfLength - cos * halfWidth },
    { x: center.x + cos * halfLength - sin * halfWidth, y: center.y + sin * halfLength + cos * halfWidth },
    { x: center.x - cos * halfLength - sin * halfWidth, y: center.y - sin * halfLength + cos * halfWidth },
  ];
}

function plateContained(
  center: Vec2,
  angle: number,
  length: number,
  width: number,
  baseFaces: FacePoly[],
  frameRing: FacePoly[],
): boolean {
  const corners = plateCorners(center, angle, length, width);
  const plate: FacePoly = { outer: corners, holes: [] };
  const plateArea = Math.abs(signedArea(corners));
  const inBase = intersectFaces([plate], baseFaces);
  if (Math.abs(areaOfFaces(inBase)) < plateArea - 0.1) return false;
  if (frameRing.length > 0) {
    const onFrame = intersectFaces([plate], frameRing);
    if (Math.abs(areaOfFaces(onFrame)) > 0.02) return false;
  }
  return true;
}

function plateCoversHole(center: Vec2, angle: number, length: number, width: number, hole: BuildHole, margin: number): boolean {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = hole.x - center.x;
  const dy = hole.y - center.y;
  const u = dx * cos + dy * sin;
  const v = -dx * sin + dy * cos;
  return Math.abs(u) <= length / 2 + margin && Math.abs(v) <= width / 2 + margin;
}

function placeJoint(
  cut: { id: string; a: Vec2; b: Vec2; joint: CutJointSettings },
  runs: CutRuns,
  others: { a: Vec2; b: Vec2 }[],
  baseFaces: FacePoly[],
  channelFaces: FacePoly[],
  holes: BuildHole[],
  holeRadius: number,
  frameRing: FacePoly[],
  seamIndex?: number,
): JointPlacement | null {
  const settings = cut.joint;
  if (settings.kind === 'frame-bridge') return null;
  const dx = runs.extendedUx;
  const dy = runs.extendedUy;
  if (Math.hypot(dx, dy) < 1) return null;
  const angle = Math.atan2(dy, dx);
  const ux = dx;
  const uy = dy;
  const extended = { a: runs.extendedA };
  const allIntervals = runs.runs;
  const intervals =
    seamIndex !== undefined && allIntervals[seamIndex] ? [allIntervals[seamIndex]] : allIntervals;
  const maxInterval = intervals.reduce(
    (max, interval) => Math.max(max, interval.end - interval.start),
    0,
  );
  if (maxInterval < 18) return null;
  const lengths = [
    settings.plateLength,
    52,
    44,
    36,
    30,
    28,
    26,
    24,
    22,
    20,
    18,
    16,
  ].filter(
    (value, index, all) =>
      value >= 16 && value <= maxInterval - 2 && all.indexOf(value) === index,
  );
  const widths = [settings.plateWidth, 22, 20, 18, 16, 14, 12, 10].filter(
    (value, index, all) => value >= 10 && all.indexOf(value) === index,
  );
  if (lengths.length === 0 || widths.length === 0) return null;
  const manual =
    typeof settings.position === 'number' && Number.isFinite(settings.position)
      ? Math.max(0, Math.min(1, settings.position))
      : null;
  const requestedCenter =
    manual === null
      ? null
      : {
          x: cut.a.x + (cut.b.x - cut.a.x) * manual,
          y: cut.a.y + (cut.b.y - cut.a.y) * manual,
        };
  // Snap the requested spot into the seam it belongs to, then probe both
  // directions so an impossible spot still lands as close as possible.
  const seamCenters: { center: Vec2; maxLength: number }[] = [];
  if (requestedCenter) {
    for (const interval of intervals) {
      const span = interval.end - interval.start;
      if (span < 4) continue;
      const along = Math.max(
        interval.start + Math.min(span / 2, 12),
        Math.min(
          interval.end - Math.min(span / 2, 12),
          (requestedCenter.x - extended.a.x) * ux + (requestedCenter.y - extended.a.y) * uy,
        ),
      );
      const limit = Math.max(0, span / 2 - Math.min(span / 2, 12));
      const steps: number[] = [0];
      for (let step = 3; step <= limit; step += 3) steps.push(step, -step);
      for (const offset of steps) {
        const position = Math.max(interval.start, Math.min(interval.end, along + offset));
        seamCenters.push({
          center: { x: extended.a.x + ux * position, y: extended.a.y + uy * position },
          maxLength: span,
        });
      }
    }
  }
  const candidates: { center: Vec2; maxLength: number }[] =
    requestedCenter
      ? seamCenters
      : intervals.map((interval) => ({
          center: {
            x: extended.a.x + ux * ((interval.start + interval.end) / 2),
            y: extended.a.y + uy * ((interval.start + interval.end) / 2),
          },
          maxLength: interval.end - interval.start,
        }));

  for (const candidate of candidates) {
    for (const tentLength of lengths) {
      if (tentLength > candidate.maxLength - 2) continue;
      for (const tentWidth of widths) {
        for (const relative of requestedCenter !== null ? [0] : [0.5, 0.38, 0.62, 0.3, 0.7]) {
          const center = requestedCenter !== null
            ? candidate.center
            : {
                x: candidate.center.x + ux * ((candidate.maxLength - 2) * relative - (candidate.maxLength - 2) / 2),
                y: candidate.center.y + uy * ((candidate.maxLength - 2) * relative - (candidate.maxLength - 2) / 2),
              };
          if (!plateContained(center, angle, tentLength, tentWidth, baseFaces, frameRing)) continue;
          if (cutCrosses(plateCorners(center, angle, tentLength, tentWidth), others)) continue;
          if (holes.some((hole) => plateCoversHole(center, angle, tentLength, tentWidth, hole, 2))) continue;
          const along = Math.max(4, tentLength / 2 - 4);
          const across = Math.max(4, tentWidth / 2 - 5);
          const toWorld = (u: number, v: number): Vec2 => ({
            x: center.x + ux * u - uy * v,
            y: center.y + uy * u + ux * v,
          });
          const probe =
            (settings.kind === 'plate-screw'
              ? settings.screwPilot / 2
              : (settings.pinDiameter + settings.clearance) / 2) + 1;
          const solid = (points: Vec2[]): boolean =>
            points.every((point) =>
              isSolidPoint(
                point,
                baseFaces,
                channelFaces,
                holes,
                holeRadius,
                frameRing,
                1.2,
                probe,
              ),
            );
          const four = [
            toWorld(-along, -across),
            toWorld(-along, across),
            toWorld(along, -across),
            toWorld(along, across),
          ];
          let points = four;
          if (!solid(four)) {
            points = [];
            for (const side of [-1, 1]) {
              const two = [toWorld(side * along, -across), toWorld(side * along, across)];
              if (solid(two)) {
                points = two;
                break;
              }
            }
            if (points.length === 0) continue;
          }
          return {
            cutId: cut.id,
            seam: seamIndex ?? 0,
            mode: settings.kind === 'plate-screw' ? 'screws' : 'pins',
            center,
            angle,
            length: tentLength,
            width: tentWidth,
            thickness: settings.plateThickness,
            points,
            settings,
          };
        }
      }
    }
  }
  return null;
}


function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Tab polygon centred on `center`; null when the flanks are impossible. */
export function dovetailPolygonAt(
  center: Vec2,
  ux: number,
  uy: number,
  seam: CutSeamSettings,
): Vec2[] | null {
  const nx = -uy;
  const ny = ux;
  const tip = seam.width / 2;
  const inset = seam.depth * Math.tan((seam.angle * Math.PI) / 180);
  const neck = tip - inset;
  if (neck < 2 || seam.depth < 2) return null;
  const s = seam.direction === -1 ? -1 : 1;
  const at = (u: number, v: number): Vec2 => ({
    x: center.x + ux * u + nx * v,
    y: center.y + uy * u + ny * v,
  });
  return [at(-neck, 0), at(neck, 0), at(tip, seam.depth * s), at(-tip, seam.depth * s)];
}

/** Tab polygon of a dovetail seam placed at a fraction of the cut; null when the flanks are impossible. */
export function dovetailPolygon(
  cut: { a: Vec2; b: Vec2 },
  seam: CutSeamSettings,
): Vec2[] | null {
  const dx = cut.b.x - cut.a.x;
  const dy = cut.b.y - cut.a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;
  const t = clamp01(seam.position);
  return dovetailPolygonAt(
    { x: cut.a.x + dx * t, y: cut.a.y + dy * t },
    dx / length,
    dy / length,
    seam,
  );
}

/** Geometry of one cut: its line, the extended line and the runs of material. */
interface CutRuns {
  length: number;
  ux: number;
  uy: number;
  extendedA: Vec2;
  extendedB: Vec2;
  extendedUx: number;
  extendedUy: number;
  runs: { start: number; end: number }[];
}

function cutRuns(
  cut: { a: Vec2; b: Vec2 },
  others: { a: Vec2; b: Vec2 }[],
  baseFaces: FacePoly[],
  bounds: Bounds,
): CutRuns | null {
  const dx = cut.b.x - cut.a.x;
  const dy = cut.b.y - cut.a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;
  const extent = cutExtent(cut, others, bounds);
  const ex = extent.b.x - extent.a.x;
  const ey = extent.b.y - extent.a.y;
  const extendedLength = Math.hypot(ex, ey);
  if (extendedLength < 1) return null;
  // A seam ends where another cut crosses it, so a fastening never sits on a crossing.
  const crossings = others
    .map((other) => segmentIntersection(extent.a, extent.b, other.a, other.b))
    .filter((hit) => !!hit && hit.u >= -1e-6 && hit.u <= 1 + 1e-6)
    .map((hit) => hit!.t * extendedLength);
  // A cut that only reaches this line without crossing it also ends the seam there.
  const projected = (point: Vec2) =>
    (point.x - extent.a.x) * (ex / extendedLength) + (point.y - extent.a.y) * (ey / extendedLength);
  const across = (point: Vec2) =>
    Math.abs((point.x - extent.a.x) * (-ey / extendedLength) + (point.y - extent.a.y) * (ex / extendedLength));
  for (const other of others) {
    for (const end of [other.a, other.b]) {
      if (across(end) > 1) continue;
      const at = projected(end);
      if (at <= 0.5 || at >= extendedLength - 0.5) continue;
      crossings.push(at);
    }
  }
  const runs: { start: number; end: number }[] = [];
  for (const interval of baseIntervals(extent.a, extent.b, baseFaces)) {
    let start = interval.start;
    const stops = crossings
      .filter((at) => at > interval.start + 1 && at < interval.end - 1)
      .sort((left, right) => left - right);
    for (const stop of stops) {
      runs.push({ start, end: stop });
      start = stop;
    }
    runs.push({ start, end: interval.end });
  }
  return {
    length,
    ux: dx / length,
    uy: dy / length,
    extendedA: extent.a,
    extendedB: extent.b,
    extendedUx: ex / extendedLength,
    extendedUy: ey / extendedLength,
    runs: runs.filter((run) => run.end - run.start > 2),
  };
}

/** World point at `along` mm from the extended start. */
function pointAt(runs: CutRuns, along: number): Vec2 {
  return {
    x: runs.extendedA.x + runs.extendedUx * along,
    y: runs.extendedA.y + runs.extendedUy * along,
  };
}

/** Fraction of the drawn cut (`a → b`) at a world point. */
function fractionOf(cut: { a: Vec2 }, runs: CutRuns, point: Vec2): number {
  return ((point.x - cut.a.x) * runs.ux + (point.y - cut.a.y) * runs.uy) / runs.length;
}

/** Keep a pointer fraction of the cut inside the seam (seams may lie outside 0..1). */
export function clampIntoSeam(range: [number, number], t: number): number {
  const lo = Math.min(range[0], range[1]);
  const hi = Math.max(range[0], range[1]);
  const span = hi - lo;
  const inset = Math.min(span / 2, Math.max(span * 0.02, 1e-4));
  return Math.max(lo + inset, Math.min(hi - inset, t));
}

/** Pointer fraction of the cut as a 0..1 value inside the seam. */
export function seamFraction(range: [number, number], t: number): number {
  const span = range[1] - range[0];
  if (Math.abs(span) < 1e-6) return 0.5;
  return Math.max(0, Math.min(1, (t - range[0]) / span));
}

function tabFits(
  polygon: Vec2[],
  seam: CutSeamSettings,
  center: Vec2,
  ux: number,
  uy: number,
  baseFaces: FacePoly[],
  channelFaces: FacePoly[],
  frameRing: FacePoly[],
  holes: BuildHole[],
  holeRadius: number,
  others: { a: Vec2; b: Vec2 }[] = [],
): boolean {
  if (cutCrosses(polygon, others)) return false;
  const nx = -uy;
  const ny = ux;
  const s = seam.direction === -1 ? -1 : 1;
  const probes = [
    ...polygon,
    { x: center.x + nx * s * 1, y: center.y + ny * s * 1 },
    { x: center.x + nx * s * (seam.depth / 2), y: center.y + ny * s * (seam.depth / 2) },
    { x: center.x - nx * s * 2, y: center.y - ny * s * 2 },
  ];
  for (const probe of probes) {
    if (!pointInFaces(baseFaces, probe)) return false;
    if (pointInFaces(channelFaces, probe)) return false;
    if (frameRing.length > 0 && pointInFaces(frameRing, probe)) return false;
    if (holes.length > 0 && distanceToHoles(probe, holes, holeRadius) < 1.5) return false;
  }
  // Corners alone are not enough: a wide tab can straddle a gap between two runs
  // of material with every corner still on solid ground.
  const tab: FacePoly = { outer: polygon, holes: [] };
  const tabArea = areaOfFaces([tab]);
  if (areaOfFaces(intersectFaces([tab], baseFaces)) < tabArea - 0.5) return false;
  if (channelFaces.length > 0 && areaOfFaces(intersectFaces([tab], channelFaces)) > 0.05) {
    return false;
  }
  if (frameRing.length > 0 && areaOfFaces(intersectFaces([tab], frameRing)) > 0.05) {
    return false;
  }
  return true;
}

function placeDovetail(
  cut: { id: string; a: Vec2; b: Vec2; seam: CutSeamSettings; clearance: number },
  runs: CutRuns,
  others: { a: Vec2; b: Vec2 }[],
  baseFaces: FacePoly[],
  channelFaces: FacePoly[],
  frameRing: FacePoly[],
  holes: BuildHole[],
  holeRadius: number,
  seamIndex?: number,
): DovetailPlacement | null {
  if (cut.seam.kind !== 'dovetail') return null;
  const picked =
    seamIndex !== undefined && runs.runs[seamIndex] ? [runs.runs[seamIndex]] : runs.runs;
  if (picked.length === 0) return null;
  // The position is a fraction of the seam itself, so 0.5 is always its middle.
  const requested = clamp01(cut.seam.position);


  // Shrink the tab instead of leaving the seam empty when the requested size
  // does not fit; the first variant is always the requested one.
  const variants: CutSeamSettings[] = [cut.seam];
  const pair = (width: number, depth: number) => ({ width, depth });
  const candidates = [
    pair(cut.seam.width, cut.seam.depth * 0.6),
    pair(cut.seam.width * 0.6, cut.seam.depth * 0.6),
    pair(16, 5),
    pair(12, 4),
    pair(10, 3),
    pair(8, 3),
    pair(7, 3),
    pair(6, 3),
    pair(6, 2.5),
  ];
  const seen = new Set([`${Math.round(cut.seam.width)}:${Math.round(cut.seam.depth)}`]);
  for (const candidate of candidates) {
    const key = `${Math.round(candidate.width)}:${Math.round(candidate.depth)}`;
    const fills = candidate.width >= 6 && candidate.depth >= 2.5 && !seen.has(key);
    if (!fills) continue;
    seen.add(key);
    variants.push({
      ...cut.seam,
      width: Math.round(candidate.width),
      depth: Math.round(candidate.depth * 10) / 10,
    });
  }

  for (const variant of variants) {
    for (const direction of [variant.direction, (variant.direction === -1 ? 1 : -1) as 1 | -1]) {
      const settings = { ...variant, direction };
      for (const run of picked) {
        const span = run.end - run.start;
        if (span < 4) continue;
        const wanted = run.start + span * requested;
        // Narrow seams need a fine sweep, long ones are fine with a coarser one.
        const stepMm = span > 60 ? 2 : 1;
        const maxSteps = Math.max(1, Math.ceil(span / stepMm));
        const offsets: number[] = [0];
        for (let step = 1; step <= maxSteps; step += 1) offsets.push(step * stepMm, -step * stepMm);
        // The tab has to stay inside its own seam: poking past its end would put half
        // of the lock into the neighbouring piece.
        const half = Math.min(span / 2, settings.width / 2 + 1);
        for (const offset of offsets) {
          const along = Math.max(run.start + half, Math.min(run.end - half, wanted + offset));
          const center = pointAt(runs, along);
          const seam = {
            ...settings,
            position: span > 1e-6 ? (along - run.start) / span : requested,
          };
          const polygon = dovetailPolygonAt(center, runs.extendedUx, runs.extendedUy, seam);
          if (!polygon) continue;
          if (
            !tabFits(
              polygon,
              seam,
              center,
              runs.extendedUx,
              runs.extendedUy,
              baseFaces,
              channelFaces,
              frameRing,
              holes,
              holeRadius,
              others,
            )
          ) {
            continue;
          }
          return {
            cutId: cut.id,
            seam: seamIndex ?? 0,
            polygon,
            center,
            clearance: cut.clearance,
            position: seam.position,
            requested,
            settings: seam,
          };
        }
      }
    }
  }
  return null;
}

export interface DovetailFitInput {
  cut: { a: Vec2; b: Vec2 };
  /** The other cuts, which bound where this one runs. */
  others: { a: Vec2; b: Vec2 }[];
  seam: number;
  baseFaces: FacePoly[];
  channelFaces: FacePoly[];
  frameRing: FacePoly[];
  holes: BuildHole[];
  holeRadius: number;
  bounds: Bounds;
}

/**
 * Search tab size, flank angle, tab side and position that fit one seam.
 * Tries the biggest tab first and stops at the first fit.
 */
export function fitDovetail(input: DovetailFitInput): CutSeamSettings | null {
  const runs = cutRuns(input.cut, input.others, input.baseFaces, input.bounds);
  const run = runs?.runs[input.seam];
  if (!runs || !run) return null;
  const span = run.end - run.start;
  if (span < 10) return null;
  const widths = [48, 40, 32, 24, 20, 16, 13, 11, 9, 8, 7, 6].filter((width) => width <= span - 2);
  const depths = [8, 4, 3];
  const angles = [12, 0];
  const directions: (1 | -1)[] = [1, -1];
  // Narrow seams only take a tab in a narrow window, so scan them finely.
  const positions = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.2, 0.8, 0.15, 0.85, 0.1, 0.9];
  let attempts = 0;
  for (const width of widths) {
    for (const position of positions) {
      for (const depth of depths) {
        for (const direction of directions) {
          for (const angle of angles) {
            if (attempts >= 1700) return null;
            attempts += 1;
            const along = run.start + span * position;
            const center = pointAt(runs, along);
            const candidate: CutSeamSettings = {
              kind: 'dovetail',
              width,
              depth,
              angle,
              direction,
              position,
            };
            const polygon = dovetailPolygonAt(center, runs.extendedUx, runs.extendedUy, candidate);
            if (!polygon) continue;
            if (
              !tabFits(
                polygon,
                candidate,
                center,
                runs.extendedUx,
                runs.extendedUy,
                input.baseFaces,
                input.channelFaces,
                input.frameRing,
                input.holes,
                input.holeRadius,
                input.others,
              )
            ) {
              continue;
            }
            return candidate;
          }
        }
      }
    }
  }
  return null;
}

interface RingInfo {
  segments: { a: Vec2; b: Vec2; length: number; start: number }[];
  total: number;
}

function ringInfo(ring: Vec2[]): RingInfo {
  const segments: RingInfo['segments'] = [];
  let total = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 1e-9) continue;
    segments.push({ a, b, length, start: total });
    total += length;
  }
  return { segments, total };
}

function ringPointAt(info: RingInfo, distance: number): { point: Vec2; tangent: Vec2 } | null {
  if (info.total < 1e-6) return null;
  const target = ((distance % info.total) + info.total) % info.total;
  for (const segment of info.segments) {
    if (target <= segment.start + segment.length + 1e-9) {
      const k = (target - segment.start) / segment.length;
      return {
        point: {
          x: segment.a.x + (segment.b.x - segment.a.x) * k,
          y: segment.a.y + (segment.b.y - segment.a.y) * k,
        },
        tangent: {
          x: (segment.b.x - segment.a.x) / segment.length,
          y: (segment.b.y - segment.a.y) / segment.length,
        },
      };
    }
  }
  const last = info.segments[info.segments.length - 1];
  return last ? { point: last.b, tangent: { x: 1, y: 0 } } : null;
}

function ringCrossings(ring: Vec2[], a: Vec2, b: Vec2): { point: Vec2; distance: number }[] {
  const info = ringInfo(ring);
  const hits: { point: Vec2; distance: number }[] = [];
  for (const segment of info.segments) {
    const hit = segmentIntersection(a, b, segment.a, segment.b);
    if (!hit || hit.u < -1e-6 || hit.u > 1 + 1e-6) continue;
    const point = {
      x: segment.a.x + (segment.b.x - segment.a.x) * hit.u,
      y: segment.a.y + (segment.b.y - segment.a.y) * hit.u,
    };
    hits.push({ point, distance: segment.start + segment.length * hit.u });
  }
  return hits;
}


/**
 * Picks one position out of every `[left, right]` pair so the gaps between the
 * sorted cuts of a closed ring are as even as possible: no tiny sliver next to a
 * huge piece.
 */
export function balanceRingCuts(
  singles: number[],
  pairs: [number, number][],
  total: number,
): number[] {
  const spread = (positions: number[]): number => {
    if (positions.length < 2) return 0;
    const sorted = [...positions].sort((a, b) => a - b);
    const gaps = sorted.map((position, index) =>
      index === sorted.length - 1 ? sorted[0] + total - position : sorted[index + 1] - position,
    );
    const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    return gaps.reduce((sum, gap) => sum + (gap - mean) ** 2, 0);
  };
  const chosen = pairs.map(([left]) => left);
  let best = spread([...singles, ...chosen]);
  for (let pass = 0; pass < 8; pass += 1) {
    let improved = false;
    for (let index = 0; index < pairs.length; index += 1) {
      const current = chosen[index];
      chosen[index] = current === pairs[index][0] ? pairs[index][1] : pairs[index][0];
      const score = spread([...singles, ...chosen]);
      if (score < best - 1e-6) {
        best = score;
        improved = true;
      } else {
        chosen[index] = current;
      }
    }
    if (!improved) break;
  }
  return [...singles, ...chosen];
}

/**
 * Frame cuts for the frame-bridge joint: the frame stays continuous across the base
 * seam and is cut once at every crossing, `bridgeLength / 2` away from the seam along
 * its profile — the side is picked so the frame pieces stay even. A crossing only
 * splits the frame when the plates on either side of it differ.
 */
export function buildFrameCuts(
  cuts: { id: string; a: Vec2; b: Vec2; joint: CutJointSettings }[],
  frameRing: FacePoly[],
  frameThickness: number,
  cells: CutCellPlan[] = [],
): FrameCutSegment[] {
  const result: FrameCutSegment[] = [];
  const seen = new Set<string>();
  const rings = frameRing
    .map((face) => face.outer)
    .filter((ring) => ring.length >= 3)
    .sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));

  for (const ring of rings) {
    const info = ringInfo(ring);
    if (info.total < 1e-6) continue;

    const add = (distance: number, bridge: boolean) => {
      const at = ringPointAt(info, distance);
      if (!at) return;
      const nx = -at.tangent.y;
      const ny = at.tangent.x;
      const probe = { x: at.point.x + nx * 1.2, y: at.point.y + ny * 1.2 };
      const sign = pointInFaces(frameRing, probe) ? 1 : -1;
      const ix = nx * sign;
      const iy = ny * sign;
      const a = { x: at.point.x - ix * 1.5, y: at.point.y - iy * 1.5 };
      const b = {
        x: at.point.x + ix * (frameThickness + 1.5),
        y: at.point.y + iy * (frameThickness + 1.5),
      };
      const key = `${Math.round(a.x * 10)}:${Math.round(a.y * 10)}:${bridge ? 1 : 0}`;
      if (seen.has(key)) return;
      seen.add(key);
      result.push({ a, b, bridge });
    };

    const cellLabelAt = (point: Vec2): string | null => {
      for (const cell of cells) {
        if (pointInPolygon(point, cell.polygon)) return cell.label;
      }
      return null;
    };

    const singles: number[] = [];
    const pairs: [number, number][] = [];
    for (const cut of cuts) {
      const hits = ringCrossings(ring, cut.a, cut.b);
      for (const hit of hits) {
        if (cut.joint.kind !== 'frame-bridge') {
          singles.push(hit.distance);
          continue;
        }
        const before = ringPointAt(info, hit.distance - 2);
        const after = ringPointAt(info, hit.distance + 2);
        const labelBefore = before && cells.length ? cellLabelAt(before.point) : null;
        const labelAfter = after && cells.length ? cellLabelAt(after.point) : null;
        if (labelBefore && labelAfter && labelBefore === labelAfter) continue;
        const half = Math.max(4, cut.joint.bridgeLength / 2);
        pairs.push([hit.distance - half, hit.distance + half]);
      }
    }

    const wrap = (distance: number) => ((distance % info.total) + info.total) % info.total;
    const placed = balanceRingCuts(
      singles.map(wrap),
      pairs.map(([a, b]) => [wrap(a), wrap(b)]),
      info.total,
    );
    // `balanceRingCuts` returns the single cuts first, then one position per pair.
    placed.forEach((distance, index) => add(distance, index >= singles.length));
  }
  return result;
}

/** Seam points around one tab: its root corner, the far side in reverse, the other corner. */
export function seamDetour(polygon: Vec2[]): Vec2[] {
  const entry = polygon[0];
  const exit = polygon[1];
  if (!entry || !exit) return [];
  return [entry, ...polygon.slice(2).reverse(), exit];
}

/** Material runs of a cut through the base: one fastening per run. */
export function seamsOf(
  cut: { a: Vec2; b: Vec2 },
  others: { a: Vec2; b: Vec2 }[],
  baseFaces: FacePoly[],
  bounds: Bounds,
): number {
  return cutRuns(cut, others, baseFaces, bounds)?.runs.length ?? 0;
}

/** The other cuts of the document, which bound where one cut runs. */
export function othersOf<T extends { a: Vec2; b: Vec2 }>(cuts: T[], index: number): { a: Vec2; b: Vec2 }[] {
  return cuts.filter((_, other) => other !== index).map((cut) => ({ a: cut.a, b: cut.b }));
}

/**
 * Turns the 2D cells into the outlines the pieces are cut from: the tab goes to its
 * own half, the socket is taken from the other one, and every piece steps back half of
 * the glue gap from its boundary. Doing it here instead of fusing a tab into the
 * finished solid keeps the seam a single clean cut — no fuse crease and no thin wedge
 * where a tab meets the kerf face.
 */
export function pieceCells(
  cells: CutCellPlan[],
  dovetails: DovetailPlacement[],
  gap: number,
): CutCellPlan[] {
  const outlines = cells.map((cell) => cell.polygon.map((point) => ({ ...point })));
  const half = Math.max(0, gap) / 2;
  for (const tab of dovetails) {
    const [p0, p1, p2, p3] = tab.polygon;
    if (!p0 || !p1 || !p2 || !p3) continue;
    const root = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
    const tip = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
    const length = Math.hypot(tip.x - root.x, tip.y - root.y) || 1;
    const ux = (tip.x - root.x) / length;
    const uy = (tip.y - root.y) / length;
    const male = outlines.findIndex((ring) =>
      pointInPolygon({ x: root.x - ux * 2, y: root.y - uy * 2 }, ring),
    );
    const female = outlines.findIndex((ring) =>
      pointInPolygon({ x: tip.x + ux * 1.5, y: tip.y + uy * 1.5 }, ring),
    );
    // The tab root lies exactly on the cut plane, so a plain union would only touch the
    // male cell along a line: push the root into that half to make the union solid.
    const back = 0.6;
    const ring: Vec2[] = [
      { x: p0.x - ux * back, y: p0.y - uy * back },
      { x: p1.x - ux * back, y: p1.y - uy * back },
      p2,
      p3,
    ];
    // Clipper reads a clockwise ring as a hole, so the tab has to wind the same way
    // as the outline it is merged into or cut out of.
    const woundLike = (like: Vec2[] | undefined) =>
      like && ringArea(ring) * ringArea(like) < 0 ? [...ring].reverse() : ring;
    if (male >= 0) {
      const face = biggestFace(unionRings([outlines[male], woundLike(outlines[male])]));
      if (face) outlines[male] = face;
    }
    if (female >= 0 && female !== male) {
      const face = biggestFace(differenceRings([outlines[female]], [woundLike(outlines[female])]));
      if (face) outlines[female] = face;
    }
  }
  return cells.map((cell, index) => {
    const ring = outlines[index];
    if (half <= 0.0001) return { ...cell, polygon: ring };
    // Every piece steps back from the seam, so the two halves never butt together.
    const shrunk = biggestFace(offsetRings([ring], -half, { join: 'miter' }));
    return { ...cell, polygon: shrunk ?? ring };
  });
}

function biggestFace(faces: FacePoly[]): Vec2[] | null {
  let best: FacePoly | null = null;
  let bestArea = 0;
  for (const face of faces) {
    const area = Math.abs(areaOfFaces([face]));
    if (area > bestArea) {
      best = face;
      bestArea = area;
    }
  }
  return best ? best.outer : null;
}

export function createCutPlan(
  doc: ProjectDoc,
  request: BuildRequest,
  baseFaces: FacePoly[],
  frameRing: FacePoly[],
  warnings: string[] = [],
): CutPlan | null {
  if (!doc.cut.enabled) return null;
  const bounds = boundsOfFaces(baseFaces, 10);
  if (!bounds) return null;
  // Cuts end on the dashed work area edge, never outside it.
  const areaBounds = workAreaBounds(doc.workArea);
  const runOf = doc.cut.cuts.map((cut, index) =>
    cutRuns(cut, othersOf(doc.cut.cuts, index), baseFaces, areaBounds),
  );
  const extentOf = runOf.map((runs) =>
    runs ? { a: runs.extendedA, b: runs.extendedB } : null,
  );
  const cells = buildCutCells(
    bounds,
    doc.cut.cuts.map((cut) => ({ a: cut.a, b: cut.b })),
    areaBounds,
  );
  const labeled = labelCells(mergeSliverCells(cells, baseFaces, doc.cut.minPiece));
  const inactive = inactiveCuts(doc.cut.cuts, labeled);
  // A cut the merge removed does not split anything, so fastenings may span it.
  const otherExtents = (index: number) =>
    extentOf.filter(
      (extent, other) =>
        other !== index && extent !== null && !inactive.includes(doc.cut.cuts[other].id),
    ) as { a: Vec2; b: Vec2 }[];
  const channelFaces = request.channelFaces ?? buildChannelFaces(request.paths, channelWidthFor(request.base, request.tape));
  const joints: JointPlacement[] = [];
  const dovetails: DovetailPlacement[] = [];
  const holeRadius = request.tape.holeDiameter / 2;
  const seams: SeamPlacement[] = [];
  doc.cut.cuts.forEach((cut, cutIndex) => {
    const runs = runOf[cutIndex];
    if (!runs) return;
    const angle = Math.atan2(cut.b.y - cut.a.y, cut.b.x - cut.a.x);
    runs.runs.forEach((run, index) => {
      const start = fractionOf(cut, runs, pointAt(runs, run.start));
      const end = fractionOf(cut, runs, pointAt(runs, run.end));
      seams.push({
        cutId: cut.id,
        index,
        center: pointAt(runs, (run.start + run.end) / 2),
        angle,
        length: run.end - run.start,
        start: Math.min(start, end),
        end: Math.max(start, end),
        hasTab: false,
        hasJoint: false,
      });
    });
  });
  const seamKey = (cutId: string, index: number) => `${cutId}:${index}`;
  const seamByKey = new Map(seams.map((seam) => [seamKey(seam.cutId, seam.index), seam]));
  doc.cut.cuts.forEach((cut, cutIndex) => {
    const runs = runOf[cutIndex];
    const template = cut.joints?.[0] ?? cut.joint;
    if (!runs || template.kind === 'frame-bridge') return;
    const seamCount = Math.max(1, runs.runs.length);
    for (let index = 0; index < seamCount; index += 1) {
      const settings = cut.joints?.[index] ?? cut.joint;
      if (settings.kind === 'frame-bridge') continue;
      const placement = placeJoint(
        { ...cut, joint: settings },
        runs,
        otherExtents(cutIndex),
        baseFaces,
        channelFaces,
        request.holes,
        holeRadius,
        frameRing,
        seamCount > 1 ? index : undefined,
      );
      if (placement && separatesCells(placement.center, placement.angle, labeled)) {
        joints.push(placement);
      } else if (!placement) {
        warnings.push(`No room for the joint on cut ${cut.id} (seam ${index + 1})`);
      }
    }
  });
  doc.cut.cuts.forEach((cut, cutIndex) => {
    const runs = runOf[cutIndex];
    if (!runs) return;
    const seamCount = Math.max(1, runs.runs.length);
    for (let index = 0; index < seamCount; index += 1) {
      const seamSettings = cut.seams?.[index] ?? cut.seam;
      if (seamSettings.kind !== 'dovetail') continue;
      const placement = placeDovetail(
        {
          ...cut,
          seam: seamSettings,
          // The dovetail play is the glue gap itself: a zero gap leaves the lock tight
          // instead of keeping the fixed plate clearance inside the socket.
          clearance: doc.cut.gap,
        },
        runs,
        otherExtents(cutIndex),
        baseFaces,
        channelFaces,
        frameRing,
        request.holes,
        holeRadius,
        seamCount > 1 ? index : undefined,
      );
      const angle = Math.atan2(cut.b.y - cut.a.y, cut.b.x - cut.a.x);
      if (placement && separatesCells(placement.center, angle, labeled)) {
        dovetails.push(placement);
      } else if (!placement) {
        warnings.push(`No room for the dovetail on cut ${cut.id} (seam ${index + 1})`);
      }
    }
  });
  // A bridge is a property of the frame around the whole cut: when any seam of a
  // cut asks for it, that cut keeps a frame segment spanning the seam.
  const bridged = doc.cut.cuts.map((cut) => {
    const seams = cut.joints?.length ? cut.joints : [cut.joint];
    return { cut, settings: seams.find((item) => item.kind === 'frame-bridge') ?? null };
  });
  const frameBridge = frameRing.length > 0 && bridged.some((item) => item.settings !== null);
  const frameCuts = frameBridge
    ? buildFrameCuts(
        bridged.map(({ cut, settings }) => ({ ...cut, joint: settings ?? cut.joint })),
        frameRing,
        request.frame.thickness,
        labeled,
      )
    : [];
  for (const joint of joints) {
    const seam = seamByKey.get(seamKey(joint.cutId, joint.seam));
    if (seam) seam.hasJoint = true;
  }
  for (const dovetail of dovetails) {
    const seam = seamByKey.get(seamKey(dovetail.cutId, dovetail.seam));
    if (seam) seam.hasTab = true;
  }
  return {
    bounds,
    cells: pieceCells(labeled, dovetails, doc.cut.gap),
    joints,
    dovetails,
    frameCuts,
    gap: doc.cut.gap,
    frameBridge,
    inactiveCuts: inactive,
    seams,
    extents: doc.cut.cuts.map((cut, index) => ({
      cutId: cut.id,
      ...(extentOf[index] ?? { a: cut.a, b: cut.b }),
    })),
    frameRing,
    warnings,
  };
}

/** Build the 2D faces used by the cut planner for the current document. */
export function buildCutFaces(
  request: BuildRequest,
  frame: FrameSettings,
): { baseFaces: FacePoly[]; frameRing: FacePoly[] } {
  const baseFaces = buildBaseFaces(request);
  let frameRing: FacePoly[] = [];
  if (frame.enabled && frame.thickness > 0) {
    const outer = insetFaces(baseFaces, frame.edgeLip + frame.glueGap);
    const inner = insetFaces(baseFaces, frame.edgeLip + frame.glueGap + frame.thickness);
    frameRing = differenceFaces(outer, inner);
  }
  return { baseFaces, frameRing };
}

function segmentIntersection(
  a: Vec2,
  b: Vec2,
  c: Vec2,
  d: Vec2,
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

/** Closed polygon of the work area, used as the boundary for cut lines. */
export function workAreaRing(workArea: { width: number; height: number }): Vec2[] {
  const halfWidth = Math.max(0.5, workArea.width / 2);
  const halfHeight = Math.max(0.5, workArea.height / 2);
  return [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight },
  ];
}

/**
 * Trim/extend a cut to the nearest work area edge or another cut segment,
 * whichever comes first from each end. Used when a cut line is created or moved.
 */
export function trimCutToNetwork(
  boundary: Vec2[],
  otherCuts: { a: Vec2; b: Vec2 }[],
  a: Vec2,
  b: Vec2,
): { a: Vec2; b: Vec2 } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.5) return { a, b };

  const events: number[] = [];
  for (let i = 0; i < boundary.length; i += 1) {
    const hit = segmentIntersection(a, b, boundary[i], boundary[(i + 1) % boundary.length]);
    if (hit && hit.u >= -1e-6 && hit.u <= 1 + 1e-6) events.push(hit.t);
  }
  for (const cut of otherCuts) {
    const hit = segmentIntersection(a, b, cut.a, cut.b);
    if (hit && hit.u >= -1e-6 && hit.u <= 1 + 1e-6) events.push(hit.t);
  }
  if (events.length === 0) return { a, b };

  const pick = (end: number, outward: 1 | -1): number => {
    const outer = events.filter((t) =>
      outward > 0 ? t >= end - 1e-6 : t <= end + 1e-6,
    );
    if (outer.length > 0) {
      return outward > 0 ? Math.min(...outer) : Math.max(...outer);
    }
    const inner = events.filter((t) =>
      outward > 0 ? t < end - 1e-6 : t > end + 1e-6,
    );
    if (inner.length > 0) {
      return outward > 0 ? Math.max(...inner) : Math.min(...inner);
    }
    return end;
  };

  const tA = pick(0, -1);
  const tB = pick(1, 1);
  const na = { x: a.x + dx * tA, y: a.y + dy * tA };
  const nb = { x: a.x + dx * tB, y: a.y + dy * tB };
  if (Math.hypot(nb.x - na.x, nb.y - na.y) < 0.5) return { a, b };
  return { a: na, b: nb };
}
