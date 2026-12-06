import { describe, expect, it } from 'vitest';
import {
  arcNodesFromCenter,
  minorArcDirection,
  rebuildArc,
  signedSweep,
  syncArcsAfterNodeMove,
  translateArc,
} from '../path/arc';
import { setNodePosition } from '../path/edit';
import { createDefaultProject, normalizeProject } from '../lib/defaults';
import type { PathArc, Subpath } from '../types/project';

function makeArcSubpath(): Subpath {
  const center = { x: 0, y: 0 };
  const nodes = arcNodesFromCenter({
    center,
    radius: 10,
    startAngle: 0,
    endAngle: Math.PI,
    direction: 1,
  });
  nodes[0].id = 'start-node';
  nodes[nodes.length - 1].id = 'end-node';
  const arc: PathArc = {
    id: 'arc-1',
    center,
    startNodeId: 'start-node',
    endNodeId: 'end-node',
    direction: 1,
  };
  return { id: 'path-1', nodes, closed: false, seamOffset: 0, arcs: [arc] };
}

describe('center arcs', () => {
  it('picks the shorter direction', () => {
    expect(minorArcDirection(0, Math.PI / 2)).toBe(1);
    expect(minorArcDirection(Math.PI / 2, 0)).toBe(-1);
    expect(minorArcDirection(0, (3 * Math.PI) / 2)).toBe(-1);
  });

  it('computes signed sweeps', () => {
    expect(signedSweep(0, Math.PI / 2, 1)).toBeCloseTo(Math.PI / 2, 6);
    expect(signedSweep(0, Math.PI / 2, -1)).toBeCloseTo((-3 * Math.PI) / 2, 6);
  });

  it('builds cubic nodes on the circle between the start and end angles', () => {
    const nodes = arcNodesFromCenter({
      center: { x: 5, y: 5 },
      radius: 10,
      startAngle: 0,
      endAngle: Math.PI,
      direction: 1,
    });
    expect(nodes.length).toBe(3);
    for (const node of nodes) {
      expect(Math.hypot(node.x - 5, node.y - 5)).toBeCloseTo(10, 6);
    }
    expect(nodes[0].x).toBeCloseTo(15, 6);
    expect(nodes[2].x).toBeCloseTo(-5, 6);
    expect(nodes[0].in).toBeUndefined();
    expect(nodes[2].out).toBeUndefined();
  });

  it('rebuilds the arc when an endpoint moves', () => {
    const subpath = makeArcSubpath();
    const endIndex = subpath.nodes.length - 1;
    const moved = setNodePosition(subpath, endIndex, 6, 6);
    const end = moved.nodes[moved.nodes.length - 1];
    // radius comes from the start point, the angle from the dragged end
    expect(Math.hypot(end.x, end.y)).toBeCloseTo(10, 4);
    expect(end.x).toBeCloseTo(Math.SQRT1_2 * 10, 3);
    expect(end.y).toBeCloseTo(Math.SQRT1_2 * 10, 3);
    expect(moved.arcs).toHaveLength(1);
    for (const node of moved.nodes) {
      expect(Math.hypot(node.x, node.y)).toBeCloseTo(10, 4);
    }
  });

  it('drops an arc when its interior node is reshaped', () => {
    const subpath = makeArcSubpath();
    const moved = setNodePosition(subpath, 1, 0, 20);
    expect(moved.arcs).toBeUndefined();
  });

  it('translates the whole arc with its center', () => {
    const subpath = makeArcSubpath();
    const moved = translateArc(subpath, 'arc-1', 10, -5);
    expect(moved.arcs?.[0].center.x).toBeCloseTo(10, 6);
    expect(moved.arcs?.[0].center.y).toBeCloseTo(-5, 6);
    expect(moved.nodes[0].x).toBeCloseTo(20, 6);
    expect(moved.nodes[0].y).toBeCloseTo(-5, 6);
    for (const node of moved.nodes) {
      expect(Math.hypot(node.x - 10, node.y + 5)).toBeCloseTo(10, 5);
    }
  });

  it('ignores unrelated node moves', () => {
    const subpath = makeArcSubpath();
    const extended: Subpath = {
      ...subpath,
      nodes: [...subpath.nodes, { x: 40, y: 40, id: 'free-node' }],
    };
    const moved = setNodePosition(extended, extended.nodes.length - 1, 50, 50);
    expect(moved.arcs).toHaveLength(1);
    expect(moved.nodes).toHaveLength(4);
    expect(moved.nodes[3].x).toBeCloseTo(50, 6);
  });

  it('keeps valid arcs when a project is loaded', () => {
    const base = createDefaultProject();
    const doc = normalizeProject({
      ...base,
      subpaths: [
        {
          id: 'loaded',
          closed: false,
          seamOffset: 0,
          nodes: [
            { x: 0, y: 0, id: 's' },
            { x: 10, y: 0, id: 'm' },
            { x: 0, y: 10, id: 'e' },
          ],
          arcs: [
            { id: 'ok', center: { x: 0, y: 0 }, startNodeId: 's', endNodeId: 'e', direction: 1 },
            { id: 'bad-node', center: { x: 0, y: 0 }, startNodeId: 's', endNodeId: 'nope', direction: 1 },
            { id: 'bad-direction', center: { x: 0, y: 0 }, startNodeId: 's', endNodeId: 'e', direction: 2 },
          ],
        },
      ],
    });
    expect(doc.subpaths[0].arcs).toHaveLength(1);
    expect(doc.subpaths[0].arcs?.[0].id).toBe('ok');
  });

  it('drops arcs whose endpoint was removed from the node list', () => {
    const subpath = makeArcSubpath();
    const withoutEnd: Subpath = { ...subpath, nodes: subpath.nodes.slice(0, -1) };
    const moved = syncArcsAfterNodeMove(withoutEnd, 'start-node');
    expect(moved.arcs?.length).toBe(1);
    expect(rebuildArc(moved, moved.arcs![0])).toBe(moved);
  });
});
