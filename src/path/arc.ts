import type { PathArc, PathNode, Subpath, Vec2 } from '../types/project';
import { dist, EPS } from './segments';

const TAU = Math.PI * 2;

export function normalizeAngle(angle: number): number {
  return ((angle % TAU) + TAU) % TAU;
}

export function angleOf(center: Vec2, point: Vec2): number {
  return Math.atan2(point.y - center.y, point.x - center.x);
}

/** Signed sweep from `startAngle` to `endAngle` in the requested direction. */
export function signedSweep(startAngle: number, endAngle: number, direction: 1 | -1): number {
  const ccw = normalizeAngle(endAngle - startAngle);
  return direction === 1 ? ccw : ccw - TAU;
}

/** The shorter way around the circle: +1 counter-clockwise, -1 clockwise. */
export function minorArcDirection(startAngle: number, endAngle: number): 1 | -1 {
  return normalizeAngle(endAngle - startAngle) <= Math.PI ? 1 : -1;
}

export function pointOnCircle(center: Vec2, radius: number, angle: number): Vec2 {
  return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
}

export interface ArcNodesOptions {
  center: Vec2;
  radius: number;
  startAngle: number;
  endAngle: number;
  direction: 1 | -1;
  maxStep?: number;
}

/** Arc from a center, radius and start/end angles as cubic Bezier nodes. */
export function arcNodesFromCenter({
  center,
  radius,
  startAngle,
  endAngle,
  direction,
  maxStep = Math.PI / 2,
}: ArcNodesOptions): PathNode[] {
  const sweep = signedSweep(startAngle, endAngle, direction);
  const steps = Math.max(1, Math.ceil(Math.abs(sweep) / maxStep));
  const step = sweep / steps;
  const handle = (4 / 3) * Math.tan(Math.abs(step) / 4) * radius;
  const nodes: PathNode[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const angle = startAngle + step * index;
    const point = pointOnCircle(center, radius, angle);
    const tangent = {
      x: -Math.sin(angle) * direction,
      y: Math.cos(angle) * direction,
    };
    nodes.push({
      ...point,
      in: { x: point.x - tangent.x * handle, y: point.y - tangent.y * handle },
      out: { x: point.x + tangent.x * handle, y: point.y + tangent.y * handle },
      smooth: true,
      kind: 'smooth',
    });
  }
  nodes[0] = { ...nodes[0], in: undefined };
  nodes[nodes.length - 1] = { ...nodes[nodes.length - 1], out: undefined };
  return nodes;
}

export function findNodeIndex(subpath: Subpath, nodeId: string | undefined): number {
  if (!nodeId) return -1;
  return subpath.nodes.findIndex((node) => node.id === nodeId);
}

export interface ArcRange {
  startIndex: number;
  endIndex: number;
}

export function arcRange(subpath: Subpath, arc: PathArc): ArcRange | null {
  const startIndex = findNodeIndex(subpath, arc.startNodeId);
  const endIndex = findNodeIndex(subpath, arc.endNodeId);
  if (startIndex < 0 || endIndex < 0 || endIndex <= startIndex) return null;
  return { startIndex, endIndex };
}

/**
 * Regenerate the nodes of one arc from its center and current endpoints.
 * The start point sets the radius, the end point the end angle.
 */
export function rebuildArc(subpath: Subpath, arc: PathArc): Subpath {
  const range = arcRange(subpath, arc);
  if (!range) return subpath;
  const { startIndex, endIndex } = range;
  const startNode = subpath.nodes[startIndex];
  const endNode = subpath.nodes[endIndex];
  const radius = arc.radius ?? dist(startNode, arc.center);
  if (radius < EPS) return subpath;
  const startAngle = angleOf(arc.center, startNode);
  const endAngle = angleOf(arc.center, endNode);
  const nodes = arcNodesFromCenter({
    center: arc.center,
    radius,
    startAngle,
    endAngle,
    direction: arc.direction,
  });
  if (nodes.length < 2) return subpath;
  nodes[0] = { ...nodes[0], id: arc.startNodeId, in: startNode.in };
  nodes[nodes.length - 1] = {
    ...nodes[nodes.length - 1],
    id: arc.endNodeId,
    out: endNode.out,
  };
  return {
    ...subpath,
    nodes: [
      ...subpath.nodes.slice(0, startIndex),
      ...nodes,
      ...subpath.nodes.slice(endIndex + 1),
    ],
  };
}

export function dropArc(subpath: Subpath, arcId: string): Subpath {
  const arcs = subpath.arcs?.filter((arc) => arc.id !== arcId);
  return { ...subpath, arcs: arcs && arcs.length > 0 ? arcs : undefined };
}

/** Move a whole arc (center and all its nodes) by a delta. */
export function translateArc(subpath: Subpath, arcId: string, dx: number, dy: number): Subpath {
  const arc = subpath.arcs?.find((item) => item.id === arcId);
  if (!arc || (!dx && !dy)) return subpath;
  const range = arcRange(subpath, arc);
  if (!range) return subpath;
  const nodes = subpath.nodes.map((node, index) => {
    if (index < range.startIndex || index > range.endIndex) return node;
    return {
      ...node,
      x: node.x + dx,
      y: node.y + dy,
      in: node.in ? { x: node.in.x + dx, y: node.in.y + dy } : undefined,
      out: node.out ? { x: node.out.x + dx, y: node.out.y + dy } : undefined,
    };
  });
  return {
    ...subpath,
    nodes,
    arcs: subpath.arcs?.map((item) =>
      item.id === arcId
        ? { ...item, center: { x: item.center.x + dx, y: item.center.y + dy } }
        : item,
    ),
  };
}

/**
 * Keep arcs consistent after one node was moved: rebuild arcs that end at the
 * node, drop arcs whose interior was reshaped.
 */
export function syncArcsAfterNodeMove(
  subpath: Subpath,
  movedNodeId: string | undefined,
  movedIndex?: number,
): Subpath {
  if (!subpath.arcs?.length) return subpath;
  let result = subpath;
  for (const arc of subpath.arcs) {
    const index =
      movedNodeId && findNodeIndex(result, movedNodeId) >= 0
        ? findNodeIndex(result, movedNodeId)
        : movedIndex ?? -1;
    const range = arcRange(result, arc);
    if (range && (index === range.startIndex || index === range.endIndex)) {
      result = rebuildArc(result, arc);
      continue;
    }
    if (range && index > range.startIndex && index < range.endIndex) {
      result = dropArc(result, arc.id);
    }
  }
  return result;
}

/** Drop arcs cut by deleting the node at `index` (call before splicing). */
export function dropArcsOnDelete(subpath: Subpath, index: number): Subpath {
  if (!subpath.arcs?.length) return subpath;
  const keep = subpath.arcs.filter((arc) => {
    const range = arcRange(subpath, arc);
    return !range || index < range.startIndex || index > range.endIndex;
  });
  return { ...subpath, arcs: keep.length > 0 ? keep : undefined };
}

/** Drop arcs broken by splitting the segment at `segmentIndex`. */
export function dropArcsOnSplit(subpath: Subpath, segmentIndex: number): Subpath {
  if (!subpath.arcs?.length) return subpath;
  const keep = subpath.arcs.filter((arc) => {
    const range = arcRange(subpath, arc);
    return !range || segmentIndex < range.startIndex || segmentIndex >= range.endIndex;
  });
  return { ...subpath, arcs: keep.length > 0 ? keep : undefined };
}

export function reverseArcs(arcs: PathArc[] | undefined): PathArc[] | undefined {
  if (!arcs?.length) return arcs;
  return arcs.map((arc) => ({
    ...arc,
    startNodeId: arc.endNodeId,
    endNodeId: arc.startNodeId,
    direction: (arc.direction === 1 ? -1 : 1) as 1 | -1,
  }));
}

/** Update arc references after two nodes are welded into one. */
export function remapArcNodeIds(
  arcs: PathArc[] | undefined,
  fromId: string,
  toId: string,
): PathArc[] | undefined {
  if (!arcs?.length || fromId === toId) return arcs;
  const remapped = arcs.map((arc) => ({
    ...arc,
    startNodeId: arc.startNodeId === fromId ? toId : arc.startNodeId,
    endNodeId: arc.endNodeId === fromId ? toId : arc.endNodeId,
  }));
  return remapped.filter((arc) => arc.startNodeId !== arc.endNodeId);
}
