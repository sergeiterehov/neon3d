import { describe, expect, it } from 'vitest';
import { arcThroughPoints, circleThroughPoints } from '../path/arc';
import { flattenSubpath } from '../path/segments';
import type { Subpath } from '../types/project';

describe('arcThroughPoints', () => {
  it('finds the circle through three points', () => {
    const circle = circleThroughPoints({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 5 });
    expect(circle).not.toBeNull();
    expect(circle?.center.x).toBeCloseTo(5, 6);
    expect(circle?.center.y).toBeCloseTo(0, 6);
    expect(circle?.radius).toBeCloseTo(5, 6);
  });

  it('builds a cubic arc that passes through the middle point', () => {
    const arc = arcThroughPoints({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 5 });
    expect(arc.nodes.length).toBe(3);
    const middle = arc.nodes[1];
    expect(middle.x).toBeCloseTo(5, 3);
    expect(middle.y).toBeCloseTo(5, 3);
    expect(middle.smooth).toBe(true);
    expect(arc.nodes[0].out).toBeDefined();
    expect(arc.nodes[0].in).toBeUndefined();
    expect(arc.nodes[arc.nodes.length - 1].out).toBeUndefined();
  });

  it('handles arcs larger than a semicircle', () => {
    const arc = arcThroughPoints({ x: 5, y: 0 }, { x: 0, y: 5 }, { x: -5, y: 0 });
    expect(arc.sweep).toBeCloseTo((-3 * Math.PI) / 2, 6);
    expect(arc.nodes).toHaveLength(4);
    expect(arc.nodes.some((node) => Math.hypot(node.x + 5, node.y) < 1e-6)).toBe(true);
  });

  it('keeps the flattened curve on the circle for clockwise arcs', () => {
    const start = { x: -133, y: -307 };
    const end = { x: 52, y: -307 };
    const through = { x: -41, y: -233 };
    const arc = arcThroughPoints(start, end, through);
    const subpath: Subpath = { id: 'a', nodes: arc.nodes, closed: false, seamOffset: 0 };
    const flat = flattenSubpath(subpath, 0.05);
    for (const point of flat.points) {
      const distance = Math.hypot(point.x - arc.center.x, point.y - arc.center.y);
      expect(distance).toBeCloseTo(arc.radius, 1);
    }
    const maxY = Math.max(...flat.points.map((point) => point.y));
    expect(maxY).toBeCloseTo(through.y, 0);
  });

  it('falls back to a straight line for collinear points', () => {
    const arc = arcThroughPoints({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 });
    expect(arc.nodes).toHaveLength(2);
    expect(arc.nodes[1].x).toBeCloseTo(10, 6);
  });
});
