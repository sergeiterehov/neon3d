import { describe, expect, it } from 'vitest';
import { flattenSubpath } from '../path/segments';
import { makeCorner, makeFillet, makeSmooth, nodeKind, splitSubpathAtNode } from '../path/edit';
import { joinSubpaths } from '../path/join';
import type { PathNode, Subpath } from '../types/project';

const square = (closed = true): Subpath => ({
  id: 'square',
  closed,
  seamOffset: 0,
  nodes: [
    { x: 0, y: 0, kind: 'corner' },
    { x: 100, y: 0, kind: 'corner' },
    { x: 100, y: 100, kind: 'corner' },
    { x: 0, y: 100, kind: 'corner' },
  ],
});

function withFilletAt(path: Subpath, index: number, radius: number): Subpath {
  const nodes = path.nodes.slice();
  nodes[index] = { ...nodes[index], kind: 'fillet', fillet: radius, in: undefined, out: undefined };
  return { ...path, nodes };
}

describe('fillet nodes', () => {
  it('replaces the corner with an arc tangent to both segments', () => {
    const path = withFilletAt(square(false), 1, 10);
    const flat = flattenSubpath(path);
    const points = flat.points;

    // The corner itself is gone, both tangent points are present.
    expect(points.some((p) => Math.abs(p.x - 100) < 1e-6 && Math.abs(p.y) < 1e-6)).toBe(false);
    expect(points.some((p) => Math.abs(p.x - 90) < 1e-6 && Math.abs(p.y) < 1e-6)).toBe(true);
    expect(points.some((p) => Math.abs(p.x - 100) < 1e-6 && Math.abs(p.y - 10) < 1e-6)).toBe(true);

    // Every point inside the cut corner sits on the circle around (90, 10).
    const inCorner = points.filter((p) => p.x > 90.000001 && p.y < 9.999999);
    expect(inCorner.length).toBeGreaterThan(1);
    for (const point of inCorner) {
      expect(Math.hypot(point.x - 90, point.y - 10)).toBeCloseTo(10, 6);
    }
  });

  it('clamps the radius to the neighbouring segment lengths', () => {
    const path = withFilletAt(square(false), 1, 500);
    const flat = flattenSubpath(path);
    // Trim is capped at 45% of the 100 mm segments.
    const tangent = flat.points.find((p) => Math.abs(p.x - 55) < 1e-6 && Math.abs(p.y) < 1e-6);
    expect(tangent).toBeDefined();
  });

  it('shortens a rounded closed square by the corner cut and adds the arcs', () => {
    let path = square(true);
    for (let index = 0; index < 4; index += 1) path = withFilletAt(path, index, 20);
    const flat = flattenSubpath(path);
    // Polyline approximation of the arcs stays slightly under the exact length.
    expect(Math.abs(flat.length - (4 * 100 - 8 * 20 + 2 * Math.PI * 20))).toBeLessThan(0.1);
    expect(flat.nodeLengths).toHaveLength(4);
    expect(flat.points[0].x).toBeCloseTo(flat.points[flat.points.length - 1].x, 6);
    expect(flat.points[0].y).toBeCloseTo(flat.points[flat.points.length - 1].y, 6);
  });

  it('switches between corner, fillet and curve without leaving handles behind', () => {
    const curved = makeSmooth(square(false), 1);
    expect(nodeKind(curved.nodes[1])).toBe('smooth');
    expect(curved.nodes[1].out).toBeDefined();

    const corner = makeCorner(curved, 1);
    expect(nodeKind(corner.nodes[1])).toBe('corner');
    expect(corner.nodes[1].in).toBeUndefined();
    expect(corner.nodes[1].out).toBeUndefined();

    const fillet = makeFillet(corner, 1, 12);
    expect(nodeKind(fillet.nodes[1])).toBe('fillet');
    expect(fillet.nodes[1].fillet).toBe(12);
    expect(fillet.nodes[1].in).toBeUndefined();
    expect(fillet.nodes[1].out).toBeUndefined();

    const backToCurve = makeSmooth(fillet, 1);
    expect(nodeKind(backToCurve.nodes[1])).toBe('smooth');
    expect(backToCurve.nodes[1].fillet).toBeUndefined();
  });
});

describe('splitSubpathAtNode', () => {
  const line = (): Subpath => ({
    id: 'line',
    closed: false,
    seamOffset: 0,
    nodes: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 30, y: 0 },
    ],
  });

  it('splits an open path into two parts that share the node', () => {
    const parts = splitSubpathAtNode(line(), 2);
    expect(parts).toHaveLength(2);
    expect(parts[0].id).toBe('line');
    expect(parts[0].nodes.map((n) => n.x)).toEqual([0, 10, 20]);
    expect(parts[1].id).not.toBe('line');
    expect(parts[1].nodes.map((n) => n.x)).toEqual([20, 30]);
    expect(parts[0].closed).toBe(false);
    expect(parts[1].closed).toBe(false);
  });

  it('breaks a closed path into one open path starting at the node', () => {
    const parts = splitSubpathAtNode(square(true), 2);
    expect(parts).toHaveLength(1);
    expect(parts[0].closed).toBe(false);
    expect(parts[0].nodes).toHaveLength(5);
    expect(parts[0].nodes[0].x).toBe(100);
    expect(parts[0].nodes[0].y).toBe(100);
    expect(parts[0].nodes[4].x).toBe(100);
    expect(parts[0].nodes[4].y).toBe(100);
  });

  it('does nothing at the ends of an open path', () => {
    const source = line();
    expect(splitSubpathAtNode(source, 0)).toEqual([source]);
    expect(splitSubpathAtNode(source, 3)).toEqual([source]);
  });
});

describe('joinSubpaths with node kinds', () => {
  it('welds the junction into a corner and keeps the neighbour kinds', () => {
    const a: Subpath = {
      id: 'a',
      closed: false,
      seamOffset: 0,
      nodes: [{ x: 0, y: 0 }, { x: 10, y: 0, kind: 'fillet', fillet: 3 } as PathNode],
    };
    const b: Subpath = {
      id: 'b',
      closed: false,
      seamOffset: 0,
      nodes: [{ x: 10, y: 0 }, { x: 20, y: 0 }],
    };
    const joined = joinSubpaths([a, b]);
    expect(joined?.nodes).toHaveLength(3);
    expect(joined?.nodes[1].kind).toBe('corner');
    expect(joined?.nodes[1].fillet).toBeUndefined();
  });
});
