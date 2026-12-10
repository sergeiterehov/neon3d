import type { BuildHole, ProjectDoc, Subpath, SubpathHoleMode } from '../types/project';
import { flattenSubpath } from '../path/segments';
import { effectivePathColor } from '../path/colors';
import { isOutlinePath, pathOutlineSize } from '../path/route';
import { mergedTapeId } from '../path/groups';
import { facesToRings, strokePath, unionRings, type FacePoly } from './clipper';
import {
  crossDistances,
  densify,
  distanceToPolyline,
  pointAlongPolyline,
  pointInRing,
  polylineLength,
  PolylineGrid,
  simplifyPolyline,
  splitPolyline,
  type Pt,
} from './polyline';
import type { BuildPath } from './types';

export type RunKind = 'centre' | 'outline';

export interface TapeRun {
  id: string;
  /** Path the run belongs to; a merged run keeps the owner of its first chain. */
  pathId: string;
  /** Owner paths of a merged run (several outlines of one colour). */
  pathIds: string[];
  /** Index of the owner in `doc.subpaths`, used to resolve the colour. */
  colorIndex: number;
  color: string;
  kind: RunKind;
  closed: boolean;
  points: Pt[];
  length: number;
  /** Phase of the cut grid along the run, mm. */
  seamOffset: number;
}

export interface TapeRuns {
  runs: TapeRun[];
  holes: BuildHole[];
  /** Runs plus construction paths, ready to become tape geometry. */
  paths: BuildPath[];
  /** Ids of the paths that are routed as outlines. */
  outlinePathIds: string[];
  /** Solid region enclosed by the laid tape: the band between the double tape. */
  fill: FacePoly[];
}

/** @deprecated kept as an alias while callers migrate. */
export type OutlineRuns = TapeRuns;

/** Endpoints closer than this are the same node of the run network, mm. */
const JOIN_TOLERANCE = 1.5;
/** Extra clearance kept from a tape that lies above, mm. */
const TRIM_GAP = 0.2;
/** Shorter leftovers are dropped instead of becoming a two-hole stub, mm. */
const MIN_RUN_LENGTH = 4;
/** Bisection steps used to find where a contour enters a keep-out band. */
const REFINE_STEPS = 12;

interface Chain {
  pathId: string;
  pathIds: string[];
  /** Merged tape the path belongs to; its own crossings never cut the tape. */
  tape: string | null;
  colorIndex: number;
  priority: number;
  color: string;
  kind: RunKind;
  points: Pt[];
  closed: boolean;
  holeMode: SubpathHoleMode;
  seamOffset: number;
}

const cache = new WeakMap<ProjectDoc, TapeRuns>();

function defaultHoleMode(doc: ProjectDoc, subpath: Subpath): SubpathHoleMode {
  if (subpath.holeMode) return subpath.holeMode;
  return doc.tape.defaultHoleMode === 'both' ? 'both' : 'start';
}

function tangentFrom(points: Pt[], atStart: boolean): Pt {
  const n = points.length;
  if (n < 2) return { x: 1, y: 0 };
  const [a, b] = atStart ? [points[0], points[1]] : [points[n - 2], points[n - 1]];
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
}

function distance(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The band `2 × size` wide around a path — the region the outline tape wraps. */
function bandFacesOf(subpath: Subpath, size: number): FacePoly[] {
  const flat = flattenSubpath(subpath, 0.2);
  let points = flat.points.map((point) => ({ x: point.x, y: point.y }));
  if (subpath.closed && points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (distance(first, last) < 1e-6) points = points.slice(0, -1);
  }
  if (points.length < 2) return [];
  return strokePath(points, size * 2, subpath.closed, 'round');
}

/** Outline contours of one path: the boundary of a band `2 × size` wide around it. */
function contoursOf(subpath: Subpath, size: number): Pt[][] {
  const rings = facesToRings(bandFacesOf(subpath, size));
  const result: Pt[][] = [];
  for (const ring of rings) {
    const simplified = simplifyPolyline(ring, 0.05, true);
    if (simplified.length < 3) continue;
    if (polylineLength(simplified, true) < MIN_RUN_LENGTH) continue;
    result.push(simplified);
  }
  return result;
}

/** Splits a chain at crossings with same-coloured outlines of other paths. */
function splitAtColourCrossings(candidates: Chain[]): Chain[] {
  const result: Chain[] = [];
  for (const candidate of candidates) {
    const cuts: number[] = [];
    if (candidate.kind !== 'outline') {
      result.push(candidate);
      continue;
    }
    for (const other of candidates) {
      if (other === candidate || other.kind !== 'outline' || other.color !== candidate.color) {
        continue;
      }
      if (candidate.tape && candidate.tape === other.tape) continue;
      cuts.push(
        ...crossDistances(candidate.points, candidate.closed, other.points, other.closed),
      );
    }
    if (cuts.length === 0) {
      result.push(candidate);
      continue;
    }
    const parts = splitPolyline(candidate.points, cuts, candidate.closed);
    if (parts.length <= 1) {
      result.push(candidate);
      continue;
    }
    for (const part of parts) {
      result.push({ ...candidate, points: part, closed: false });
    }
  }
  return result;
}

/**
 * Cuts away the stretches of a chain that fall into the keep-out band of a
 * higher-priority tape of another colour: the upper tape passes through and
 * the lower one ends on both sides of it.
 */
function trimAgainstHigher(
  chain: Chain,
  blockers: Chain[],
  radius: number,
  halfWidth: number,
): Chain[] {
  if (blockers.length === 0) return [chain];
  const grids = blockers.map(
    (blocker) => new PolylineGrid(blocker.points, blocker.closed, radius * 2),
  );
  const blockedAt = (point: Pt) => grids.some((grid) => grid.within(point, radius));
  // A piece trapped between the two sides of a closed upper loop is not a usable
  // tape run: the lower tape is interrupted across the whole crossing. A piece that
  // merely starts or ends inside a big loop is kept — its other end is free.
  const interiorRings = blockers
    .filter((blocker) => blocker.closed)
    .map((blocker) => ({ ring: blocker.points }));
  // An end that lies on a blocker's ring is a cut end; any other end belongs to the
  // path itself (or is continued by another chain).
  const onSomeRing = (point: Pt) =>
    grids.some((grid) => grid.within(point, radius + 0.05));
  // The band corners of a straight end cap reach further than the centre line, so an
  // oblique crossing would let a corner poke into the upper tape. Shave such an end
  // back until both corners of its cap clear every blocker.
  const cornerClear = (point: Pt, tangent: Pt) => {
    const nx = -tangent.y * halfWidth;
    const ny = tangent.x * halfWidth;
    const left = { x: point.x + nx, y: point.y + ny };
    const right = { x: point.x - nx, y: point.y - ny };
    return grids.every(
      (grid) => !grid.within(left, halfWidth + 0.05) && !grid.within(right, halfWidth + 0.05),
    );
  };
  const shaveEnd = (piece: Pt[], fromStart: boolean): Pt[] => {
    if (piece.length < 2) return piece;
    const ordered = fromStart ? piece : [...piece].reverse();
    const length = polylineLength(ordered);
    const limit = Math.min(length / 2, 8);
    const clearAt = (at: number) => {
      const hit = pointAlongPolyline(ordered, at, false);
      return !hit || cornerClear(hit.point, hit.tangent);
    };
    if (clearAt(0)) return piece;
    let shaved = limit;
    for (let at = 0.1; at <= limit + 1e-9; at += 0.1) {
      if (clearAt(at)) {
        shaved = at;
        break;
      }
    }
    const hit = pointAlongPolyline(ordered, shaved, false);
    if (!hit) return piece;
    const truncated: Pt[] = [hit.point];
    let travelled = 0;
    for (let index = 1; index < ordered.length; index += 1) {
      travelled += distance(ordered[index - 1], ordered[index]);
      if (travelled > shaved + 1e-9) truncated.push(ordered[index]);
    }
    return fromStart ? truncated : truncated.reverse();
  };
  /**
   * A fragment cut on both sides that lies inside a closed upper loop is trapped
   * there: dropping it lets the lower tape end at the loop edge and continue on the
   * other side of it. A piece that reaches the end of its path always stays, so a
   * single tape is never cut off short.
   */
  const trappedInsideLoop = (piece: Pt[]) => {
    if (piece.length < 2) return false;
    if (!onSomeRing(piece[0]) || !onSomeRing(piece[piece.length - 1])) return false;
    return interiorRings.some(({ ring }) => piece.every((point) => pointInRing(ring, point)));
  };
  // Closed rings are walked as a chain that returns to its start, so a single
  // blocked stretch can be cut out with the usual open-chain logic.
  const ring = chain.closed ? [...chain.points, chain.points[0]] : chain.points;
  // Sampling density has to beat the contour vertex spacing, otherwise a short
  // crossing can slip between two vertices.
  const points = densify(ring, 0.75);
  const count = points.length;
  const flags = points.map(blockedAt);
  if (flags.every((blocked) => !blocked)) return [chain];
  if (flags.every((blocked) => blocked)) return [];

  const boundary = (from: Pt, to: Pt): Pt => {
    let lo = 0;
    let hi = 1;
    const startBlocked = blockedAt(from);
    for (let step = 0; step < REFINE_STEPS; step += 1) {
      const mid = (lo + hi) / 2;
      const point = { x: from.x + (to.x - from.x) * mid, y: from.y + (to.y - from.y) * mid };
      if (blockedAt(point) === startBlocked) lo = mid;
      else hi = mid;
    }
    const t = (lo + hi) / 2;
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  };

  const pieces: Pt[][] = [];
  let current: Pt[] = flags[0] ? [] : [{ ...points[0] }];
  for (let i = 0; i < count - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const aBlocked = flags[i];
    const bBlocked = flags[i + 1];
    if (aBlocked === bBlocked) {
      if (!aBlocked) current.push({ ...b });
      continue;
    }
    const edge = boundary(a, b);
    if (aBlocked) {
      // Leaving the band: the run restarts on the boundary.
      current = [edge, { ...b }];
    } else {
      // Entering the band: the run stops on the boundary.
      current.push(edge);
      if (current.length >= 2) pieces.push(current);
      current = [];
    }
  }
  if (current.length >= 2) pieces.push(current);
  if (chain.closed && pieces.length > 1) {
    const first = pieces[0];
    const last = pieces[pieces.length - 1];
    if (distance(first[0], last[last.length - 1]) < 1e-6) {
      pieces.pop();
      pieces[0] = [...last, ...first.slice(1)];
    }
  }
  // Anything that had to be trimmed is interrupted by the upper tape, so the
  // remaining pieces are open runs with two ends of their own.
  return pieces
    .filter((piece) => !trappedInsideLoop(piece))
    .map((piece) => {
      let shaved = piece;
      if (onSomeRing(shaved[0])) shaved = shaveEnd(shaved, true);
      if (shaved.length >= 2 && onSomeRing(shaved[shaved.length - 1])) {
        shaved = shaveEnd(shaved, false);
      }
      return shaved;
    })
    .map((piece) => simplifyPolyline(piece, 0.05))
    .filter((piece) => polylineLength(piece) >= MIN_RUN_LENGTH)
    .map((piece) => ({ ...chain, points: piece, closed: false }));
}

/** Greedy chain merging: the pair that continues most smoothly wins. */
function mergeChains(chains: Chain[]): Chain[] {
  const pool = chains.map((chain) => ({ ...chain }));
  if (pool.length <= 1) return pool;
  for (;;) {
    let best: { cost: number; i: number; j: number; reverseI: boolean; reverseJ: boolean } | null =
      null;
    for (let i = 0; i < pool.length; i += 1) {
      const a = pool[i];
      if (a.closed) continue;
      for (let j = i; j < pool.length; j += 1) {
        const b = pool[j];
        if (b.closed) continue;
        if (i === j) {
          // Closing a run on itself.
          const gap = distance(a.points[0], a.points[a.points.length - 1]);
          const straight =
            1 - (tangentFrom(a.points, false).x * tangentFrom(a.points, true).x +
              tangentFrom(a.points, false).y * tangentFrom(a.points, true).y);
          const cost = gap + straight * 2;
          if (gap <= JOIN_TOLERANCE && (!best || cost < best.cost)) {
            best = { cost, i, j, reverseI: false, reverseJ: true };
          }
          continue;
        }
        if (a.color !== b.color || a.kind !== 'outline' || b.kind !== 'outline') continue;
        const options: [boolean, boolean, number, number][] = [
          [false, false, distance(a.points[a.points.length - 1], b.points[0]), 1],
          [false, true, distance(a.points[a.points.length - 1], b.points[b.points.length - 1]), -1],
          [true, false, distance(a.points[0], b.points[0]), 1],
          [true, true, distance(a.points[0], b.points[b.points.length - 1]), -1],
        ];
        for (const [reverseI, reverseJ, gap, sign] of options) {
          if (gap > JOIN_TOLERANCE) continue;
          const outTangent = tangentFrom(a.points, !reverseI);
          const inTangent = tangentFrom(b.points, reverseJ);
          const dot = outTangent.x * inTangent.x * sign + outTangent.y * inTangent.y * sign;
          const cost = gap + (1 - dot) * 2;
          if (!best || cost < best.cost) best = { cost, i, j, reverseI, reverseJ };
        }
      }
    }
    if (!best) break;
    const { i, j, reverseI, reverseJ } = best;
    if (i === j) {
      const chain = pool[i];
      pool[i] = { ...chain, closed: true, points: chain.points.slice(0, -1) };
      continue;
    }
    const a = pool[i];
    const b = pool[j];
    const left = reverseI ? [...a.points].reverse() : a.points;
    const right = reverseJ ? [...b.points].reverse() : b.points;
    const merged: Chain = {
      ...a,
      pathIds: [...new Set([...a.pathIds, ...b.pathIds])],
      points: [...left, ...right.slice(1)],
      closed: false,
    };
    pool.splice(j, 1);
    pool.splice(i, 1, merged);
  }
  return pool;
}

function holesOf(
  run: Chain,
  doc: ProjectDoc,
  isCutEnd: (point: Pt, chain: Chain) => boolean,
  /** True when a hole of the given radius fits here without touching a tape above. */
  hasRoom: (point: Pt, chain: Chain, holeRadius: number) => boolean,
): BuildHole[] {
  const holes: BuildHole[] = [];
  const add = (point: Pt, at: number) => {
    holes.push({ subpathId: run.pathId, x: point.x, y: point.y, at });
  };
  const length = polylineLength(run.points, run.closed);
  if (run.closed) {
    const seam = run.kind === 'outline' ? 0 : ((run.seamOffset % length) + length) % length;
    const at = pointAlongPolyline(run.points, seam, true);
    add(at?.point ?? run.points[0], seam);
    return holes;
  }
  const owner = doc.subpaths.find((subpath) => subpath.id === run.pathId);
  const flat = owner ? flattenSubpath(owner).points : [];
  const naturalStart = flat[0];
  const naturalEnd = flat[flat.length - 1];
  const isNear = (point: Pt, target?: Pt) =>
    !!target && Math.hypot(point.x - target.x, point.y - target.y) < 0.6;
  // A cut end is always terminated by a wire hole; the natural ends follow the
  // path's hole mode.
  const wants = (point: Pt): boolean => {
    if (isNear(point, naturalStart)) {
      return run.holeMode === 'start' || run.holeMode === 'both';
    }
    if (isNear(point, naturalEnd)) {
      return run.holeMode === 'end' || run.holeMode === 'both';
    }
    return true;
  };
  // A hole on a cut end must sit fully under its own tape, otherwise it would be
  // drilled through the tape that crosses above: walk it inwards until it fits.
  const holeRadius = Math.max(0.5, doc.tape.holeDiameter / 2);
  const place = (at: number) => pointAlongPolyline(run.points, at, false)?.point ?? null;
  const insetAt = (atEnd: boolean, end: Pt): number => {
    const limit = length / 2;
    // A free end keeps its hole at the tip as long as the hole clears other tapes.
    if (!isCutEnd(end, run) && hasRoom(end, run, holeRadius)) return 0;
    for (let inset = Math.min(holeRadius + 0.6, limit); inset <= limit + 1e-9; inset += 0.25) {
      const point = place(atEnd ? length - inset : inset);
      if (point && hasRoom(point, run, holeRadius)) return inset;
    }
    return limit;
  };
  const first = run.points[0];
  if (wants(first)) {
    const inset = insetAt(false, first);
    const point = inset > 0 ? place(inset) : first;
    if (point) add(point, inset);
  }
  const last = run.points[run.points.length - 1];
  if (wants(last)) {
    const inset = insetAt(true, last);
    const point = inset > 0 ? place(length - inset) : last;
    if (point) add(point, length - inset);
  }
  return holes;
}

/**
 * Tape runs of the whole document. A path routed along its centre contributes one
 * run; an outline path contributes the contour of its band. Crossings are resolved
 * by object-list order: the higher tape stays continuous and the lower one is cut,
 * unless both outlines share a colour — then they merge into one run.
 */
export function computeTapeRuns(doc: ProjectDoc): TapeRuns {
  const cached = cache.get(doc);
  if (cached) return cached;

  const entries = doc.subpaths
    .map((subpath, index) => ({ subpath, index }))
    .filter(({ subpath }) => subpath.kind !== 'construction');

  const constructionPaths: BuildPath[] = doc.subpaths
    .filter((subpath) => subpath.kind === 'construction')
    .map((subpath) => {
      const flat = flattenSubpath(subpath, 0.03);
      return {
        id: subpath.id,
        closed: subpath.closed,
        points: flat.points.map((point) => [point.x, point.y] as [number, number]),
        kind: 'construction' as const,
      };
    })
    .filter((path) => path.points.length >= 2);

  if (entries.length === 0) {
    const empty: TapeRuns = { runs: [], holes: [], paths: [], outlinePathIds: [], fill: [] };
    cache.set(doc, empty);
    return empty;
  }

  const candidates: Chain[] = [];
  const outlinePathIds: string[] = [];
  const bandFaces: FacePoly[] = [];
  for (const { subpath, index } of entries) {
    const color = effectivePathColor(doc, subpath, index);
    const holeMode = defaultHoleMode(doc, subpath);
    const tape = mergedTapeId(doc.groups, subpath.groupId);
    if (isOutlinePath(doc, subpath)) {
      outlinePathIds.push(subpath.id);
      const size = pathOutlineSize(doc, subpath);
      bandFaces.push(...bandFacesOf(subpath, size));
      for (const points of contoursOf(subpath, size)) {
        candidates.push({
          pathId: subpath.id,
          pathIds: [subpath.id],
          tape,
          colorIndex: index,
          priority: index,
          color,
          kind: 'outline',
          points,
          closed: true,
          holeMode,
          seamOffset: 0,
        });
      }
      continue;
    }
    const flat = flattenSubpath(subpath, 0.2);
    let points = flat.points.map((point) => ({ x: point.x, y: point.y }));
    if (subpath.closed && points.length > 1) {
      const first = points[0];
      const last = points[points.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) points = points.slice(0, -1);
    }
    if (points.length < 2) continue;
    candidates.push({
      pathId: subpath.id,
      pathIds: [subpath.id],
      tape,
      colorIndex: index,
      priority: index,
      color,
      kind: 'centre',
      points,
      closed: subpath.closed,
      holeMode,
      seamOffset: subpath.seamOffset,
    });
  }

  const split = splitAtColourCrossings(candidates);
  const radius = doc.tape.width / 2 + TRIM_GAP;
  const trimmed: Chain[] = [];
  for (const chain of split) {
    const blockers = candidates.filter((candidate) => {
      if (candidate.priority >= chain.priority) return false;
      // One merged tape crosses itself freely: no cut, no trimmed ends.
      if (candidate.tape && candidate.tape === chain.tape) return false;
      // Same-coloured outlines merge later instead of cutting each other.
      if (candidate.kind === 'outline' && chain.kind === 'outline' && candidate.color === chain.color) {
        return false;
      }
      return true;
    });
    trimmed.push(...trimAgainstHigher(chain, blockers, radius, doc.tape.width / 2));
  }

  const merged = mergeChains(trimmed);
  const runs: TapeRun[] = merged.map((chain, index) => ({
    id: `run:${index}`,
    pathId: chain.pathId,
    pathIds: chain.pathIds,
    colorIndex: chain.colorIndex,
    color: chain.color,
    kind: chain.kind,
    closed: chain.closed,
    points: chain.points,
    length: polylineLength(chain.points, chain.closed),
    seamOffset: chain.seamOffset,
  }));

  // A run end that touches a higher tape is a cut end: its wire hole has to be moved
  // inwards so it does not land under that tape.
  const isCutEnd = (point: Pt, chain: Chain) =>
    candidates.some((candidate) => {
      if (candidate.priority >= chain.priority) return false;
      if (candidate.tape && candidate.tape === chain.tape) return false;
      if (
        candidate.kind === 'outline' &&
        chain.kind === 'outline' &&
        candidate.color === chain.color
      ) {
        return false;
      }
      return distanceToPolyline(candidate.points, candidate.closed, point) <= radius + 0.05;
    });
  const hasRoom = (point: Pt, chain: Chain, holeRadius: number) =>
    !candidates.some((candidate) => {
      if (candidate.priority >= chain.priority) return false;
      if (candidate.tape && candidate.tape === chain.tape) return false;
      if (
        candidate.kind === 'outline' &&
        chain.kind === 'outline' &&
        candidate.color === chain.color
      ) {
        return false;
      }
      const reach = doc.tape.width / 2 + holeRadius;
      return distanceToPolyline(candidate.points, candidate.closed, point) < reach;
    });
  const holes = merged.flatMap((chain) => holesOf(chain, doc, isCutEnd, hasRoom));

  // The fill is the material between the two sides of the double tape, so a letter
  // stays hollow in the middle instead of becoming a solid block.
  const result: TapeRuns = {
    runs,
    holes,
    fill: unionRings(facesToRings(bandFaces)),
    paths: [
      ...runs.map((run) => ({
        id: run.id,
        closed: run.closed,
        points: run.points.map((point) => [point.x, point.y] as [number, number]),
        kind: 'strip' as const,
      })),
      ...constructionPaths,
    ],
    outlinePathIds,
  };
  cache.set(doc, result);
  return result;
}

/** Total outline length and the number of tape runs of one path. */
export function runStats(runs: TapeRun[], pathId: string): { length: number; count: number } {
  let length = 0;
  let count = 0;
  for (const run of runs) {
    if (!run.pathIds.includes(pathId)) continue;
    length += run.length;
    count += 1;
  }
  return { length, count: Math.max(1, count) };
}
