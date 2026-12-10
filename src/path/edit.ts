import type { NodeKind, PathArc, PathNode, Subpath, Vec2 } from '../types/project';
import {
  dropArcsOnDelete,
  dropArcsOnSplit,
  remapArcNodeIds,
  reverseArcs,
  syncArcsAfterNodeMove,
} from './arc';
import { makeId } from '../lib/id';
import {
  boundsOfSubpaths,
  dist,
  EPS,
  flattenSubpath,
  nearestOnSubpath,
  segmentsOf,
  splitCubic,
} from './segments';

export function setNodePosition(subpath: Subpath, index: number, x: number, y: number): Subpath {
  const node = subpath.nodes[index];
  if (!node) return subpath;
  const dx = x - node.x;
  const dy = y - node.y;
  const nodes = subpath.nodes.slice();
  nodes[index] = {
    ...node,
    x,
    y,
    in: node.in ? { x: node.in.x + dx, y: node.in.y + dy } : undefined,
    out: node.out ? { x: node.out.x + dx, y: node.out.y + dy } : undefined,
  };
  return syncArcsAfterNodeMove({ ...subpath, nodes }, node.id, index);
}

export function setNodeHandle(
  subpath: Subpath,
  index: number,
  which: 'in' | 'out',
  point: Vec2,
): Subpath {
  const node = subpath.nodes[index];
  if (!node) return subpath;
  const nodes = subpath.nodes.slice();
  const isStraight = dist(point, node) < 0.05;
  const next: PathNode = { ...node };
  if (isStraight) {
    if (which === 'in') next.in = undefined;
    else next.out = undefined;
  } else {
    next[which] = { x: point.x, y: point.y };
    next.kind = 'smooth';
    next.fillet = undefined;
    if (next.smooth) {
      const other = which === 'in' ? 'out' : 'in';
      const mirrored = { x: node.x * 2 - point.x, y: node.y * 2 - point.y };
      if (next[other] && dist(next[other], node) > EPS) {
        next[other] = mirrored;
      }
    }
  }
  nodes[index] = next;
  return syncArcsAfterNodeMove({ ...subpath, nodes }, node.id, index);
}

/** Outgoing handle of a smooth node as an angle (degrees) and a length, mm. */
export function nodeCurve(node: PathNode): { angle: number; tension: number } {
  const handle = node.out ?? node.in;
  if (!handle) return { angle: 0, tension: 0 };
  const dx = handle.x - node.x;
  const dy = handle.y - node.y;
  return { angle: (Math.atan2(dy, dx) * 180) / Math.PI, tension: Math.hypot(dx, dy) };
}

/** Smooth node with mirrored handles at the given angle (degrees) and distance (mm). */
export function setNodeCurve(
  input: Subpath,
  index: number,
  angle: number,
  tension: number,
): Subpath {
  const node = input.nodes[index];
  if (!node) return input;
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad) * tension;
  const dy = Math.sin(rad) * tension;
  const nodes = input.nodes.slice();
  nodes[index] = {
    ...node,
    kind: 'smooth',
    smooth: true,
    fillet: undefined,
    out: { x: node.x + dx, y: node.y + dy },
    in: { x: node.x - dx, y: node.y - dy },
  };
  return syncArcsAfterNodeMove({ ...input, nodes }, node.id, index);
}

/**
 * Handles that continue the curve straight through the neighbours: the tangent at
 * the node follows the chord between them, and the handles reach a third of the way
 * to each neighbour.
 */
export function tangentCurve(
  input: Subpath,
  index: number,
): { angle: number; tension: number } {
  const nodes = input.nodes;
  const count = nodes.length;
  const node = nodes[index];
  if (!node) return { angle: 0, tension: 0 };
  const hasPrev = input.closed || index > 0;
  const hasNext = input.closed || index < count - 1;
  const prev = hasPrev ? nodes[(index - 1 + count) % count] : null;
  const next = hasNext ? nodes[(index + 1) % count] : null;
  const from = prev ?? node;
  const to = next ?? node;
  const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  const room = Math.min(
    prev ? dist(node, prev) : Number.POSITIVE_INFINITY,
    next ? dist(node, next) : Number.POSITIVE_INFINITY,
  );
  const tension = Number.isFinite(room) ? Math.max(0.5, room / 3) : 5;
  return { angle, tension };
}

export function nodeKind(node: PathNode): NodeKind {
  if (node.kind) return node.kind;
  return node.smooth || node.in || node.out ? 'smooth' : 'corner';
}

function withoutArcsAt(subpath: Subpath, index: number): Subpath {
  if (!subpath.arcs?.length) return subpath;
  const keep = subpath.arcs.filter((arc) => {
    const start = subpath.nodes.findIndex((node) => node.id === arc.startNodeId);
    const end = subpath.nodes.findIndex((node) => node.id === arc.endNodeId);
    return start < 0 || end < 0 || index < start || index > end;
  });
  return { ...subpath, arcs: keep.length ? keep : undefined };
}

export function makeCorner(input: Subpath, index: number): Subpath {
  const subpath = withoutArcsAt(input, index);
  const nodes = subpath.nodes.slice();
  const node = nodes[index];
  if (!node) return subpath;
  nodes[index] = {
    ...node,
    kind: 'corner',
    smooth: false,
    fillet: undefined,
    in: undefined,
    out: undefined,
  };
  return { ...subpath, nodes };
}

/** Sharp corner replaced by a tangent arc of the given radius. */
export function makeFillet(input: Subpath, index: number, radius?: number): Subpath {
  const subpath = withoutArcsAt(input, index);
  const nodes = subpath.nodes.slice();
  const node = nodes[index];
  if (!node) return subpath;
  const n = nodes.length;
  const prev = nodes[(index - 1 + n) % n] ?? node;
  const next = nodes[(index + 1) % n] ?? node;
  const room = Math.min(dist(node, prev), dist(node, next));
  const fallback = Math.max(1, Math.min(100, room * 0.25 || 10));
  nodes[index] = {
    ...node,
    kind: 'fillet',
    smooth: false,
    in: undefined,
    out: undefined,
    fillet: Math.max(0.1, radius ?? node.fillet ?? fallback),
  };
  return { ...subpath, nodes };
}

export function makeSmooth(input: Subpath, index: number): Subpath {
  const subpath = withoutArcsAt(input, index);
  const nodes = subpath.nodes.slice();
  const node = nodes[index];
  if (!node) return subpath;
  const next: PathNode = { ...node, smooth: true, kind: 'smooth', fillet: undefined };
  if (next.in && !next.out) {
    next.out = { x: node.x * 2 - next.in.x, y: node.y * 2 - next.in.y };
  } else if (next.out && !next.in) {
    next.in = { x: node.x * 2 - next.out.x, y: node.y * 2 - next.out.y };
  } else if (!next.in && !next.out) {
    const nodesRef = subpath.nodes;
    const n = nodesRef.length;
    const prev = nodesRef[(index - 1 + n) % n] ?? node;
    const follow = nodesRef[(index + 1) % n] ?? node;
    const dir = { x: follow.x - prev.x, y: follow.y - prev.y };
    const len = Math.hypot(dir.x, dir.y) || 1;
    const k = Math.min(dist(node, prev), dist(node, follow)) * 0.25 || 5;
    next.in = { x: node.x - (dir.x / len) * k, y: node.y - (dir.y / len) * k };
    next.out = { x: node.x + (dir.x / len) * k, y: node.y + (dir.y / len) * k };
  }
  nodes[index] = next;
  return { ...subpath, nodes };
}

export function splitSegment(subpath: Subpath, segmentIndex: number, t: number): Subpath {
  const segs = segmentsOf(subpath);
  const seg = segs[segmentIndex];
  if (!seg) return subpath;
  const clamped = Math.max(0.001, Math.min(0.999, t));
  const split = splitCubic(seg, clamped);
  const base = dropArcsOnSplit(subpath, segmentIndex);
  const nodes = base.nodes.slice();
  const a = { ...nodes[seg.index] };
  const b = { ...nodes[seg.nextIndex] };
  if (!seg.isLine) {
    a.out = { x: split.left.c1.x, y: split.left.c1.y };
    b.in = { x: split.right.c2.x, y: split.right.c2.y };
  }
  const newNode: PathNode = {
    x: split.point.x,
    y: split.point.y,
    in: seg.isLine ? undefined : { x: split.right.c1.x, y: split.right.c1.y },
    out: seg.isLine ? undefined : { x: split.left.c2.x, y: split.left.c2.y },
    smooth: !seg.isLine,
    kind: seg.isLine ? 'corner' : 'smooth',
  };
  nodes[seg.index] = a;
  nodes[seg.nextIndex] = b;
  if (subpath.closed && seg.index === subpath.nodes.length - 1) {
    nodes.push(newNode);
  } else {
    nodes.splice(seg.index + 1, 0, newNode);
  }
  return { ...base, nodes };
}

export function insertNodeAtPoint(subpath: Subpath, point: Vec2): { subpath: Subpath; index: number } | null {
  const nearest = nearestOnSubpath(subpath, point);
  if (!nearest) return null;
  const next = splitSegment(subpath, nearest.seg, nearest.t);
  if (next === subpath) return null;
  const inserted = next.nodes.findIndex(
    (node) => Math.abs(node.x - nearest.point.x) < 1e-6 && Math.abs(node.y - nearest.point.y) < 1e-6,
  );
  return { subpath: next, index: inserted >= 0 ? inserted : 0 };
}

function copyNode(node: PathNode): PathNode {
  return {
    ...node,
    in: node.in ? { ...node.in } : undefined,
    out: node.out ? { ...node.out } : undefined,
  };
}

/** Keep only the parametric arcs fully inside the given node list. */
function arcsWithin(arcs: PathArc[] | undefined, nodes: PathNode[]): PathArc[] | undefined {
  if (!arcs?.length) return undefined;
  const kept = arcs.filter((arc) => {
    const start = nodes.findIndex((node) => node.id === arc.startNodeId);
    const end = nodes.findIndex((node) => node.id === arc.endNodeId);
    return start >= 0 && end > start;
  });
  return kept.length ? kept.map((arc) => ({ ...arc, center: { ...arc.center } })) : undefined;
}

/**
 * Break a path at one node. An open path becomes two paths that share the node,
 * a closed loop becomes one open path starting and ending at that node.
 */
export function splitSubpathAtNode(subpath: Subpath, index: number): Subpath[] {
  const nodes = subpath.nodes;
  const n = nodes.length;
  if (n < 3 || index < 0 || index >= n) return [subpath];

  if (!subpath.closed) {
    if (index === 0 || index === n - 1) return [subpath];
    const head = nodes.slice(0, index + 1).map(copyNode);
    const tail = nodes.slice(index).map(copyNode);
    return [
      {
        ...subpath,
        nodes: head,
        closed: false,
        arcs: arcsWithin(subpath.arcs, head),
      },
      {
        ...subpath,
        id: makeId('path'),
        name: undefined,
        nodes: tail,
        closed: false,
        seamOffset: 0,
        cloneOf: undefined,
        cloneOffset: undefined,
        colorId: subpath.colorId,
        arcs: arcsWithin(subpath.arcs, tail),
      },
    ];
  }

  const rotated = [...nodes.slice(index), ...nodes.slice(0, index)].map(copyNode);
  const last: PathNode = { ...copyNode(rotated[0]), id: makeId('node') };
  rotated.push(last);
  return [
    {
      ...subpath,
      nodes: rotated,
      closed: false,
      seamOffset: 0,
      arcs: arcsWithin(subpath.arcs, rotated),
    },
  ];
}

export function deleteNode(subpath: Subpath, index: number): Subpath | null {
  if (subpath.nodes.length <= 2) return null;
  const base = dropArcsOnDelete(subpath, index);
  const nodes = base.nodes.slice();
  nodes.splice(index, 1);
  return { ...base, nodes };
}

export function reverseSubpath(subpath: Subpath): Subpath {
  const nodes = subpath.nodes
    .slice()
    .reverse()
    .map((node) => ({
      ...node,
      in: node.out ? { ...node.out } : undefined,
      out: node.in ? { ...node.in } : undefined,
    }));
  return { ...subpath, nodes, seamOffset: 0, arcs: reverseArcs(subpath.arcs) };
}

export function setSubpathClosed(subpath: Subpath, closed: boolean): Subpath {
  if (!closed) return { ...subpath, closed: false };
  if (subpath.nodes.length < 2) return subpath;
  const nodes = subpath.nodes.slice();
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  let arcs = subpath.arcs;
  if (nodes.length > 2 && dist(first, last) < 1e-6) {
    nodes[0] = { ...first, in: last.in ?? first.in };
    nodes.pop();
    if (last.id && first.id) arcs = remapArcNodeIds(arcs, last.id, first.id);
  }
  const result = { ...subpath, closed: true, nodes, arcs };
  if (!arcs?.length) return result;
  const kept = arcs.filter((arc) => {
    const start = nodes.findIndex((node) => node.id === arc.startNodeId);
    const end = nodes.findIndex((node) => node.id === arc.endNodeId);
    return start >= 0 && end > start;
  });
  return { ...result, arcs: kept.length > 0 ? kept : undefined };
}

export function translateSubpath(subpath: Subpath, dx: number, dy: number): Subpath {
  return {
    ...subpath,
    arcs: subpath.arcs?.map((arc) => ({
      ...arc,
      center: { x: arc.center.x + dx, y: arc.center.y + dy },
    })),
    nodes: subpath.nodes.map((node) => ({
      ...node,
      x: node.x + dx,
      y: node.y + dy,
      in: node.in ? { x: node.in.x + dx, y: node.in.y + dy } : undefined,
      out: node.out ? { x: node.out.x + dx, y: node.out.y + dy } : undefined,
    })),
  };
}

export function scaleSubpath(subpath: Subpath, factor: number, center: Vec2): Subpath {
  const transform = (p: Vec2): Vec2 => ({
    x: center.x + (p.x - center.x) * factor,
    y: center.y + (p.y - center.y) * factor,
  });
  return {
    ...subpath,
    arcs: subpath.arcs?.map((arc) => ({ ...arc, center: transform(arc.center) })),
    cloneOffset: subpath.cloneOffset
      ? { x: subpath.cloneOffset.x * factor, y: subpath.cloneOffset.y * factor }
      : undefined,
    nodes: subpath.nodes.map((node) => ({
      ...transform(node),
      id: node.id,
      in: node.in ? transform(node.in) : undefined,
      out: node.out ? transform(node.out) : undefined,
      smooth: node.smooth,
      kind: node.kind,
      fillet: node.fillet ? node.fillet * Math.abs(factor) : undefined,
    })),
  };
}

export function fitSubpathsToArea(
  subpaths: Subpath[],
  width: number,
  height: number,
  margin = 0.04,
): Subpath[] {
  const bounds = boundsOfSubpaths(subpaths);
  if (!bounds) return subpaths;
  const bw = Math.max(bounds.maxX - bounds.minX, 1e-6);
  const bh = Math.max(bounds.maxY - bounds.minY, 1e-6);
  const factor = Math.min((width * (1 - margin * 2)) / bw, (height * (1 - margin * 2)) / bh);
  if (!Number.isFinite(factor) || factor <= 0) return subpaths;
  const center = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  const scaled = subpaths.map((sp) => scaleSubpath(sp, factor, center));
  const newBounds = boundsOfSubpaths(scaled);
  if (!newBounds) return subpaths;
  const dx = (newBounds.minX + newBounds.maxX) / 2;
  const dy = (newBounds.minY + newBounds.maxY) / 2;
  return scaled.map((sp) => translateSubpath(sp, -dx, -dy));
}

export function scaleSubpathToLength(subpath: Subpath, targetLength: number): Subpath {
  const length = flattenSubpath(subpath).length;
  if (length < EPS || targetLength <= 0) return subpath;
  const bounds = boundsOfSubpaths([subpath]);
  if (!bounds) return subpath;
  const center = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  return scaleSubpath(subpath, targetLength / length, center);
}
