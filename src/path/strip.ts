import type { BuildHole, ProjectDoc, Subpath } from '../types/project';
import {
  bendPositions,
  flattenSubpath,
  fitDirection,
  pointAtLength,
  type BendInfo,
  type PointAtLength,
} from './segments';
import { setNodePosition } from './edit';

export interface CutMark {
  at: number;
  point: { x: number; y: number };
  tangent: { x: number; y: number };
  kind: 'cut' | 'seam';
}

export interface StripMetrics {
  length: number;
  pitch: number;
  sections: number;
  targetLength: number;
  remainder: number;
  waste: number;
  fits: boolean;
  marks: CutMark[];
  bends: BendInfo[];
  seam: PointAtLength;
  cutCount: number;
}

export function modulo(value: number, m: number): number {
  if (m <= 0) return 0;
  const r = value % m;
  return r < 0 ? r + m : r;
}

export function computeStripMetrics(
  subpath: Subpath,
  pitch: number,
  seamOffset = 0,
  tolerance = 0.005,
): StripMetrics {
  const flat = flattenSubpath(subpath);
  const length = flat.length;
  const safePitch = pitch > 0 ? pitch : 1;
  const sections = Math.max(1, Math.round(length / safePitch));
  const targetLength = sections * safePitch;
  const remainder = length - targetLength;
  const waste = Math.max(0, targetLength - length);
  // A length that misses a whole pitch by no more than the tolerance still counts as
  // a match: the tape does not have to be trimmed.
  const fits = Math.abs(remainder) <= Math.max(0, tolerance);
  const marks: CutMark[] = [];
  const seen = new Set<string>();

  const pushMark = (at: number, kind: 'cut' | 'seam') => {
    if (at < -1e-6 || at > length + 1e-6) return;
    const clamped = Math.max(0, Math.min(length, at));
    const key = `${kind === 'seam' ? 's' : 'c'}:${clamped.toFixed(4)}`;
    if (seen.has(key)) return;
    const p = pointAtLength(flat, clamped);
    marks.push({ at: clamped, point: p.point, tangent: p.tangent, kind });
  };

  if (subpath.closed) {
    const seamAt = modulo(seamOffset, length);
    pushMark(seamAt, 'seam');
    for (let k = 1; k * safePitch < length - 1e-6; k += 1) {
      pushMark(modulo(seamAt + k * safePitch, length), 'cut');
    }
  } else {
    for (let at = 0; at <= length + 1e-6; at += safePitch) {
      pushMark(at, 'cut');
    }
  }
  marks.sort((a, b) => a.at - b.at);
  const seamAt = subpath.closed ? modulo(seamOffset, length) : 0;
  const seam = pointAtLength(flat, seamAt);
  const bends = bendPositions(subpath);
  return {
    length,
    pitch: safePitch,
    sections,
    targetLength,
    remainder,
    waste,
    fits,
    marks,
    bends,
    seam,
    cutCount: marks.filter((m) => m.kind === 'cut').length,
  };
}

export function computeHoles(doc: ProjectDoc): BuildHole[] {
  const holes: BuildHole[] = [];
  const diameter = doc.tape.holeDiameter;
  if (diameter <= 0) return holes;
  for (const subpath of doc.subpaths) {
    if (subpath.kind === 'construction') continue;
    const flat = flattenSubpath(subpath);
    if (flat.length < 1e-6) continue;
    const mode = subpath.holeMode ?? doc.tape.defaultHoleMode;
    if (mode === 'none') continue;
    if (subpath.closed) {
      const at = modulo(subpath.seamOffset, flat.length);
      const p = pointAtLength(flat, at);
      holes.push({ subpathId: subpath.id, x: p.point.x, y: p.point.y, at });
      continue;
    }
    const add = (at: number) => {
      const p = pointAtLength(flat, at);
      holes.push({ subpathId: subpath.id, x: p.point.x, y: p.point.y, at });
    };
    if (mode === 'start' || mode === 'both') add(0);
    if (mode === 'end' || mode === 'both') add(flat.length);
  }
  return holes;
}

export interface MagnetResult {
  subpath: Subpath;
  fitted: boolean;
  movement: number;
  length: number;
  targetLength: number;
}

/**
 * Nudges a node along the direction that changes the path length the most so
 * that the total length becomes a multiple of the cut pitch.
 */
export function magnetFitNode(
  subpath: Subpath,
  nodeIndex: number,
  pitch: number,
  tolerance: number,
): MagnetResult | null {
  const node = subpath.nodes[nodeIndex];
  if (!node || pitch <= 0 || tolerance <= 0) return null;
  const flat = flattenSubpath(subpath);
  const length = flat.length;
  if (length < 1e-6) return null;
  const sections = Math.max(1, Math.round(length / pitch));
  const target = sections * pitch;
  const dir = fitDirection(subpath, nodeIndex);
  const baseX = node.x;
  const baseY = node.y;

  const evaluate = (t: number) => {
    const candidate = setNodePosition(
      subpath,
      nodeIndex,
      baseX + dir.x * t,
      baseY + dir.y * t,
    );
    return { candidate, length: flattenSubpath(candidate).length };
  };

  const steps = 48;
  let bestT = 0;
  let bestError = Math.abs(length - target);
  let bestCandidate = subpath;
  let bestLength = length;
  for (let i = -steps; i <= steps; i += 1) {
    const t = (tolerance * i) / steps;
    const { candidate, length: candidateLength } = evaluate(t);
    const error = Math.abs(candidateLength - target);
    if (error < bestError) {
      bestError = error;
      bestT = t;
      bestCandidate = candidate;
      bestLength = candidateLength;
    }
  }
  // Refine around the best coarse sample.
  let span = tolerance / steps;
  for (let pass = 0; pass < 3; pass += 1) {
    span /= 2;
    for (let i = -2; i <= 2; i += 1) {
      const t = bestT + (span * i) / 2;
      if (Math.abs(t) > tolerance) continue;
      const { candidate, length: candidateLength } = evaluate(t);
      const error = Math.abs(candidateLength - target);
      if (error < bestError) {
        bestError = error;
        bestT = t;
        bestCandidate = candidate;
        bestLength = candidateLength;
      }
    }
  }
  const fitted = bestError < 0.002 && Math.abs(bestT) <= tolerance + 1e-9;
  return {
    subpath: fitted ? bestCandidate : subpath,
    fitted,
    movement: bestT,
    length: fitted ? bestLength : length,
    targetLength: target,
  };
}
