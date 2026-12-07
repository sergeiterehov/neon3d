import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '../lib/defaults';
import { createBuildRequest } from '../geometry/request';
import {
  autoCutLines,
  boundsOfFaces,
  buildCutCells,
  extendLine,
  splitPolygon,
  type Bounds,
} from '../geometry/cuts';
import { buildCutFaces } from '../geometry/cuts';
import type { ProjectDoc } from '../types/project';

const bounds: Bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };

describe('cut cells', () => {
  it('splits a rectangle by a vertical line', () => {
    const [left, right] = splitPolygon(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      { x: 50, y: 0 },
      { x: 50, y: 100 },
    );
    expect(left.length).toBeGreaterThanOrEqual(3);
    expect(right.length).toBeGreaterThanOrEqual(3);
    expect(left.every((point) => point.x <= 50.001)).toBe(true);
    expect(right.every((point) => point.x >= 49.999)).toBe(true);
  });

  it('builds cells for crossing cuts', () => {
    const cells = buildCutCells(bounds, [
      { a: { x: 50, y: -10 }, b: { x: 50, y: 110 } },
      { a: { x: -10, y: 40 }, b: { x: 110, y: 40 } },
    ]);
    expect(cells).toHaveLength(4);
  });

  it('extends a line to the bounds', () => {
    const line = extendLine({ x: 20, y: 20 }, { x: 80, y: 80 }, bounds);
    expect(line.a.x).toBeCloseTo(0, 3);
    expect(line.a.y).toBeCloseTo(0, 3);
    expect(line.b.x).toBeCloseTo(100, 3);
    expect(line.b.y).toBeCloseTo(100, 3);
  });

  it('generates a fit-to-bed grid', () => {
    const lines = autoCutLines(
      { minX: 0, minY: 0, maxX: 600, maxY: 400 },
      { bedX: 240, bedY: 240, bedZ: 240, margin: 8 },
    );
    expect(lines).toHaveLength(3);
    expect(lines.filter((line) => Math.abs(line.a.x - line.b.x) < 1e-6)).toHaveLength(2);
    expect(lines.filter((line) => Math.abs(line.a.y - line.b.y) < 1e-6)).toHaveLength(1);
  });
});

describe('cut plan', () => {
  const makeDoc = (): ProjectDoc => {
    const doc = createDefaultProject();
    return {
      ...doc,
      base: { ...doc.base, method: 'rect', followWorkArea: true },
      frame: { ...doc.frame, enabled: false },
      cut: {
        ...doc.cut,
        enabled: true,
        cuts: [
          {
            id: 'cut-1',
            a: { x: 0, y: -300 },
            b: { x: 0, y: 300 },
            joint: { ...doc.cut.joint },
          },
        ],
      },
    };
  };

  it('places a back plate on a solid base', () => {
    const doc = makeDoc();
    const request = createBuildRequest(doc);
    expect(request.cutPlan).not.toBeNull();
    const plan = request.cutPlan;
    if (!plan) return;
    expect(plan.cells.length).toBe(2);
    expect(plan.joints.length).toBe(1);
    const joint = plan.joints[0];
    expect(joint.points).toHaveLength(4);
    expect(joint.length).toBeGreaterThanOrEqual(18);
    expect(joint.width).toBeGreaterThanOrEqual(14);
    expect(joint.center.x).toBeCloseTo(0, 1);
  });

  it('builds cut faces and bounds for auto layout', () => {
    const doc = makeDoc();
    const request = createBuildRequest(doc);
    const { baseFaces } = buildCutFaces(request, doc.frame);
    const box = boundsOfFaces(baseFaces, 0);
    expect(box).not.toBeNull();
    expect(box?.maxX).toBeCloseTo(300, 1);
    expect(box?.maxY).toBeCloseTo(200, 1);
  });

  it('does not create a cut plan when cutting is disabled', () => {
    const doc = createDefaultProject();
    const request = createBuildRequest(doc);
    expect(request.cutPlan).toBeUndefined();
  });
});
