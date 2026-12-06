import type { PathNode, Vec2 } from '../types/project';

export interface Circle {
  center: Vec2;
  radius: number;
}

/** Circle through three points, or null when they are (near) collinear. */
export function circleThroughPoints(a: Vec2, b: Vec2, c: Vec2): Circle | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-6) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const center = {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
  const radius = Math.hypot(a.x - center.x, a.y - center.y);
  if (!Number.isFinite(radius) || radius > 1e6) return null;
  return { center, radius };
}

const TAU = Math.PI * 2;

function normalizeAngle(angle: number): number {
  return ((angle % TAU) + TAU) % TAU;
}

export interface ArcGeometry {
  nodes: PathNode[];
  sweep: number;
  radius: number;
  center: Vec2;
}

/**
 * Arc from `start` to `end` passing through `through`, expressed as cubic nodes.
 * Each segment spans at most `maxStep` radians so the cubic approximation stays tight.
 */
export function arcThroughPoints(
  start: Vec2,
  end: Vec2,
  through: Vec2,
  maxStep = Math.PI / 2,
): ArcGeometry {
  const circle = circleThroughPoints(start, end, through);
  if (!circle) {
    return {
      nodes: [{ ...start }, { ...end }],
      sweep: 0,
      radius: 0,
      center: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
    };
  }
  const { center, radius } = circle;
  const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
  const endAngle = Math.atan2(end.y - center.y, end.x - center.x);
  const throughAngle = Math.atan2(through.y - center.y, through.x - center.x);
  const ccwSweep = normalizeAngle(endAngle - startAngle) || TAU;
  const ccwThrough = normalizeAngle(throughAngle - startAngle);
  const sweep = ccwThrough <= ccwSweep + 1e-9 ? ccwSweep : ccwSweep - TAU;
  const direction = Math.sign(sweep) || 1;
  const steps = Math.max(1, Math.ceil(Math.abs(sweep) / maxStep));
  const step = sweep / steps;
  const handle = (4 / 3) * Math.tan(Math.abs(step) / 4) * radius;
  const nodes: PathNode[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const angle = startAngle + step * index;
    const point = {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    };
    const tangent = {
      x: -Math.sin(angle) * direction,
      y: Math.cos(angle) * direction,
    };
    nodes.push({
      ...point,
      in: { x: point.x - tangent.x * handle, y: point.y - tangent.y * handle },
      out: { x: point.x + tangent.x * handle, y: point.y + tangent.y * handle },
      smooth: true,
    });
  }
  nodes[0] = { ...nodes[0], in: undefined };
  nodes[nodes.length - 1] = { ...nodes[nodes.length - 1], out: undefined };
  return { nodes, sweep, radius, center };
}
