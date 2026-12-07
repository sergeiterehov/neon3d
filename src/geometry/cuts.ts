import type {
  CutJointSettings,
  CutSettings,
  FrameSettings,
  ProjectDoc,
  Vec2,
} from '../types/project';
import { buildBaseFaces, buildChannelFaces, channelWidthFor } from './baseArea';
import {
  differenceFaces,
  insetFaces,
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

export interface CutPlan {
  bounds: Bounds;
  cells: CutCellPlan[];
  joints: JointPlacement[];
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

export function buildCutCells(bounds: Bounds, cuts: { a: Vec2; b: Vec2 }[]): Vec2[][] {
  let cells: Vec2[][] = [
    [
      { x: bounds.minX, y: bounds.minY },
      { x: bounds.maxX, y: bounds.minY },
      { x: bounds.maxX, y: bounds.maxY },
      { x: bounds.minX, y: bounds.maxY },
    ],
  ];
  for (const cut of cuts) {
    const next: Vec2[][] = [];
    for (const cell of cells) {
      const [left, right] = splitPolygon(cell, cut.a, cut.b);
      const leftArea = left.length >= 3 ? Math.abs(signedArea(left)) : 0;
      const rightArea = right.length >= 3 ? Math.abs(signedArea(right)) : 0;
      if (leftArea > 0.5 && rightArea > 0.5) {
        next.push(left, right);
      } else {
        next.push(cell);
      }
    }
    cells = next;
  }
  return cells.filter((cell) => cell.length >= 3 && Math.abs(signedArea(cell)) > 1);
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
  const intervals: { start: number; end: number }[] = [];
  let start: number | null = null;
  const count = Math.ceil(total / step);
  for (let index = 0; index <= count; index += 1) {
    const t = Math.min(total, index * step);
    const point = { x: a.x + (dx / total) * t, y: a.y + (dy / total) * t };
    const inside = pointInFaces(baseFaces, point);
    if (inside && start === null) start = t;
    if (!inside && start !== null) {
      intervals.push({ start, end: Math.max(start, t - step) });
      start = null;
    }
  }
  if (start !== null) intervals.push({ start, end: total });
  return intervals.filter((interval) => interval.end - interval.start > 2);
}

function plateSamples(center: Vec2, angle: number, length: number, width: number): Vec2[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const points: Vec2[] = [];
  for (const u of [-0.5, -0.25, 0, 0.25, 0.5]) {
    for (const v of [-0.5, 0, 0.5]) {
      points.push({
        x: center.x + cos * length * u - sin * width * v,
        y: center.y + sin * length * u + cos * width * v,
      });
    }
  }
  return points;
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
  baseFaces: FacePoly[],
  channelFaces: FacePoly[],
  holes: BuildHole[],
  holeRadius: number,
  frameRing: FacePoly[],
  bounds: Bounds,
): JointPlacement | null {
  const settings = cut.joint;
  const extended = extendLine(cut.a, cut.b, bounds);
  const dx = extended.b.x - extended.a.x;
  const dy = extended.b.y - extended.a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;
  const angle = Math.atan2(dy, dx);
  const ux = dx / length;
  const uy = dy / length;
  const intervals = baseIntervals(extended.a, extended.b, baseFaces);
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
  ].filter(
    (value, index, all) =>
      value >= 18 && value <= maxInterval - 2 && all.indexOf(value) === index,
  );
  const widths = [settings.plateWidth, 22, 20, 18, 16, 14].filter(
    (value, index, all) => value >= 14 && all.indexOf(value) === index,
  );
  if (lengths.length === 0 || widths.length === 0) return null;

  for (const interval of intervals) {
    const intervalLength = interval.end - interval.start;
    for (const tentLength of lengths) {
      if (tentLength > intervalLength - 2) continue;
      for (const tentWidth of widths) {
        for (const relative of [0.5, 0.38, 0.62, 0.3, 0.7]) {
          const t = interval.start + intervalLength * relative;
          const center = { x: extended.a.x + ux * t, y: extended.a.y + uy * t };
          const samples = plateSamples(center, angle, tentLength, tentWidth);
          if (!samples.every((point) => pointInFaces(baseFaces, point))) continue;
          if (frameRing.length > 0 && samples.some((point) => pointInFaces(frameRing, point))) continue;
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
  const cells = buildCutCells(bounds, doc.cut.cuts.map((cut) => ({ a: cut.a, b: cut.b })));
  const labeled = labelCells(cells);
  const channelFaces = request.channelFaces ?? buildChannelFaces(request.paths, channelWidthFor(request.base, request.tape));
  const joints: JointPlacement[] = [];
  for (const cut of doc.cut.cuts) {
    const placement = placeJoint(
      cut,
      baseFaces,
      channelFaces,
      request.holes,
      request.tape.holeDiameter / 2,
      frameRing,
      bounds,
    );
    if (placement) joints.push(placement);
    else warnings.push(`No room for the joint on cut ${cut.id}`);
  }
  return { bounds, cells: labeled, joints, warnings };
}

/** Build the 2D faces used by the cut planner for the current document. */
export function buildCutFaces(
  request: BuildRequest,
  frame: FrameSettings,
): { baseFaces: FacePoly[]; frameRing: FacePoly[] } {
  const warnings: { code: string; severity: 'warning'; message: string }[] = [];
  const baseFaces = buildBaseFaces(request, warnings);
  let frameRing: FacePoly[] = [];
  if (frame.enabled && frame.thickness > 0) {
    const outer = insetFaces(baseFaces, frame.edgeLip + frame.glueGap);
    const inner = insetFaces(baseFaces, frame.edgeLip + frame.glueGap + frame.thickness);
    frameRing = differenceFaces(outer, inner);
  }
  return { baseFaces, frameRing };
}
