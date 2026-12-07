import { describe, expect, it } from 'vitest';
import { joinSubpaths } from '../path/join';
import { arcNodesFromCenter } from '../path/arc';
import type { PathArc, Subpath } from '../types/project';

const path = (id: string, points: [number, number][]): Subpath => ({
  id,
  closed: false,
  seamOffset: 0,
  nodes: points.map(([x, y]) => ({ x, y })),
});

describe('joinSubpaths', () => {
  it('joins two paths at their nearest ends', () => {
    const a = path('a', [[0, 0], [10, 0]]);
    const b = path('b', [[30, 0], [20, 0]]);
    const joined = joinSubpaths([a, b]);
    expect(joined).not.toBeNull();
    expect(joined?.id).toBe('a');
    expect(joined?.nodes.map((node) => node.x)).toEqual([0, 10, 20, 30]);
    expect(joined?.nodes[1].out).toBeUndefined();
    expect(joined?.nodes[2].in).toBeUndefined();
  });

  it('welds coincident ends into one node', () => {
    const a = path('a', [[0, 0], [10, 0]]);
    const b = path('b', [[10, 0], [20, 0]]);
    const joined = joinSubpaths([a, b]);
    expect(joined?.nodes.map((node) => node.x)).toEqual([0, 10, 20]);
    expect(new Set(joined?.nodes.map((node) => node.id)).size).toBe(3);
  });

  it('keeps parametric arcs when joining', () => {
    const nodes = arcNodesFromCenter({
      center: { x: 0, y: 0 },
      radius: 10,
      startAngle: 0,
      endAngle: Math.PI / 2,
      direction: 1,
    });
    nodes[0].id = 'arc-start';
    nodes[nodes.length - 1].id = 'arc-end';
    const arc: PathArc = {
      id: 'arc',
      center: { x: 0, y: 0 },
      startNodeId: 'arc-start',
      endNodeId: 'arc-end',
      direction: 1,
    };
    const arcPath: Subpath = { id: 'arc-path', nodes, closed: false, seamOffset: 0, arcs: [arc] };
    const tail = path('tail', [[0, 10], [0, 20]]);
    const joined = joinSubpaths([arcPath, tail]);
    expect(joined?.arcs).toHaveLength(1);
    expect(joined?.arcs?.[0].id).toBe('arc');
    const startIndex = joined?.nodes.findIndex((node) => node.id === 'arc-start') ?? -1;
    const endIndex = joined?.nodes.findIndex((node) => node.id === 'arc-end') ?? -1;
    expect(startIndex).toBeGreaterThanOrEqual(0);
    expect(endIndex).toBeGreaterThan(startIndex);
    expect(joined?.nodes.length).toBe(nodes.length + tail.nodes.length - 1);
  });

  it('ignores closed paths and single inputs', () => {
    expect(joinSubpaths([path('a', [[0, 0], [1, 0]])])).toBeNull();
    const closed = { ...path('c', [[0, 0], [1, 0], [1, 1]]), closed: true };
    expect(joinSubpaths([closed, path('b', [[2, 0], [3, 0]])])).toBeNull();
  });
});
