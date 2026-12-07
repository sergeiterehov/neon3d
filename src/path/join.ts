import type { PathNode, Subpath } from '../types/project';
import { dist } from './segments';
import { reverseSubpath } from './edit';
import { makeId } from '../lib/id';
import { remapArcNodeIds } from './arc';

const WELD_EPS = 1e-6;

interface Candidate {
  index: number;
  chainEnd: 'start' | 'end';
  pathEnd: 'start' | 'end';
  distance: number;
}

function clonePath(path: Subpath): Subpath {
  return {
    ...path,
    closed: false,
    nodes: path.nodes.map((node) => ({
      ...node,
      id: node.id ?? makeId('node'),
      in: node.in ? { ...node.in } : undefined,
      out: node.out ? { ...node.out } : undefined,
    })),
    arcs: path.arcs?.map((arc) => ({ ...arc, center: { ...arc.center } })),
  };
}

function weldNode(a: PathNode, b: PathNode): PathNode {
  return {
    ...a,
    in: a.in ? { ...a.in } : undefined,
    out: b.out ? { ...b.out } : undefined,
    smooth: false,
    kind: 'corner',
    fillet: undefined,
  };
}

function detach(a: PathNode, b: PathNode): void {
  a.out = undefined;
  b.in = undefined;
}

/**
 * Join open subpaths into one by repeatedly attaching the part whose endpoint
 * is closest to either end of the chain. Coincident ends are welded; otherwise
 * the nearest ends are connected with a straight segment.
 */
export function joinSubpaths(input: Subpath[]): Subpath | null {
  const paths = input
    .filter((path) => !path.closed && path.nodes.length >= 2)
    .map(clonePath);
  if (paths.length < 2) return null;

  const chain = paths[0];
  const remaining = paths.slice(1);

  while (remaining.length > 0) {
    const chainStart = chain.nodes[0];
    const chainEnd = chain.nodes[chain.nodes.length - 1];
    let best: Candidate | null = null;

    for (let index = 0; index < remaining.length; index += 1) {
      const path = remaining[index];
      const start = path.nodes[0];
      const end = path.nodes[path.nodes.length - 1];
      const options: Candidate[] = [
        { index, chainEnd: 'end', pathEnd: 'start', distance: dist(chainEnd, start) },
        { index, chainEnd: 'end', pathEnd: 'end', distance: dist(chainEnd, end) },
        { index, chainEnd: 'start', pathEnd: 'start', distance: dist(chainStart, start) },
        { index, chainEnd: 'start', pathEnd: 'end', distance: dist(chainStart, end) },
      ];
      for (const option of options) {
        if (!best || option.distance < best.distance) best = option;
      }
    }

    if (!best) break;
    const picked: Candidate = best;
    let part = remaining.splice(picked.index, 1)[0];
    const reverse =
      (picked.chainEnd === 'end' && picked.pathEnd === 'end') ||
      (picked.chainEnd === 'start' && picked.pathEnd === 'start');
    if (reverse) part = reverseSubpath(part);

    if (picked.chainEnd === 'end') {
      const a = chain.nodes[chain.nodes.length - 1];
      const b = part.nodes[0];
      if (dist(a, b) < WELD_EPS) {
        part.arcs = remapArcNodeIds(part.arcs, b.id as string, a.id as string);
        chain.nodes[chain.nodes.length - 1] = weldNode(a, b);
        chain.nodes.push(...part.nodes.slice(1));
      } else {
        detach(a, b);
        chain.nodes.push(...part.nodes);
      }
    } else {
      const a = part.nodes[part.nodes.length - 1];
      const b = chain.nodes[0];
      if (dist(a, b) < WELD_EPS) {
        // The merged node keeps the id of the part's end, so chain arcs that
        // referenced the chain start have to follow it.
        chain.arcs = remapArcNodeIds(chain.arcs, b.id as string, a.id as string);
        const merged = weldNode(a, b);
        chain.nodes = [...part.nodes.slice(0, -1), merged, ...chain.nodes.slice(1)];
      } else {
        detach(a, b);
        chain.nodes = [...part.nodes, ...chain.nodes];
      }
    }
    if (part.arcs?.length) chain.arcs = [...(chain.arcs ?? []), ...part.arcs];
  }

  // Node ids are preserved, so parametric arcs stay valid after the join.
  return { ...chain, closed: false, arcs: chain.arcs?.length ? chain.arcs : undefined };
}
