import { describe, expect, it } from 'vitest';
import { parsePathData, pathToString } from '../path/parse';
import {
  boundsOfSubpaths,
  flattenSubpath,
  nearestOnSubpath,
  totalLength,
} from '../path/segments';
import { computeHoles, computeStripMetrics, magnetFitNode } from '../path/strip';
import { createRoundedRectSubpath, createSampleSubpath } from '../path/shapes';
import { createDefaultProject, normalizeProject } from '../lib/defaults';
import { fitSubpathsToArea, scaleSubpathToLength, translateSubpath } from '../path/edit';
import {
  pointerMovedBeyond,
  snapPoint,
  translateFromGrab,
} from '../viewport/helpers';
import { collectChecks } from '../geometry/checks';

describe('path parsing and metrics', () => {
  it('keeps a clicked node still and preserves its grab offset when dragged', () => {
    const origin = { x: 10, y: 20 };
    const grab = { x: 10.4, y: 20.3 };
    expect(pointerMovedBeyond({ x: 100, y: 100 }, { x: 101, y: 100 })).toBe(false);
    expect(pointerMovedBeyond({ x: 100, y: 100 }, { x: 103, y: 100 })).toBe(true);
    const clicked = translateFromGrab(origin, grab, grab);
    expect(clicked.x).toBeCloseTo(origin.x);
    expect(clicked.y).toBeCloseTo(origin.y);
    const dragged = translateFromGrab(origin, grab, { x: 11.4, y: 22.3 });
    expect(dragged.x).toBeCloseTo(11);
    expect(dragged.y).toBeCloseTo(22);
  });

  it('rounds all four corners of the sample rectangle without a cusp', () => {
    const path = createRoundedRectSubpath(440, 260, 40);
    expect(path.nodes).toHaveLength(4);
    expect(path.nodes.every((node) => node.kind === 'fillet')).toBe(true);
    expect(path.nodes.every((node) => node.in === undefined && node.out === undefined)).toBe(true);
    const points = flattenSubpath(path).points;
    const area = Math.abs(
      points.reduce((acc, point, index) => {
        const next = points[(index + 1) % points.length];
        return acc + (point.x * next.y - next.x * point.y);
      }, 0) / 2,
    );
    const expected = 440 * 260 - (4 - Math.PI) * 40 * 40;
    // Corners are tangent arcs, so the polyline is a hair under the exact area;
    // a folded corner handle would lose roughly 380 mm² here.
    expect(Math.abs(area - expected)).toBeLessThan(30);
    for (const point of points) {
      expect(Math.abs(point.x)).toBeLessThanOrEqual(220.05);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(130.05);
    }
  });

  it('parses a closed square and measures its length', () => {
    const result = parsePathData('M 0 0 L 100 0 L 100 100 L 0 100 Z');
    expect(result.errors).toEqual([]);
    expect(result.subpaths).toHaveLength(1);
    const subpath = result.subpaths[0];
    expect(subpath.closed).toBe(true);
    expect(subpath.nodes).toHaveLength(4);
    expect(totalLength([subpath])).toBeCloseTo(400, 6);
  });

  it('round-trips path data through the serializer', () => {
    const d = 'M 0 0 C 20 0 40 20 40 40 L 80 40 Q 100 40 100 60 Z';
    const first = parsePathData(d);
    const second = parsePathData(pathToString(first.subpaths));
    expect(second.errors).toEqual([]);
    expect(totalLength(second.subpaths)).toBeCloseTo(totalLength(first.subpaths), 2);
  });

  it('supports multiple subpaths and arcs', () => {
    const result = parsePathData(
      'M 0 0 L 80 0 L 80 80 L 0 80 Z M 120 0 L 200 0 L 200 80 L 120 80 Z',
    );
    expect(result.subpaths).toHaveLength(2);
    const circle = parsePathData('M 90 50 A 40 40 0 1 0 10 50 A 40 40 0 1 0 90 50 Z');
    expect(circle.errors).toEqual([]);
    expect(flattenSubpath(circle.subpaths[0]).length).toBeGreaterThan(240);
    expect(flattenSubpath(circle.subpaths[0]).length).toBeLessThan(260);
  });

  it('finds the closest point on a segment', () => {
    const [subpath] = parsePathData('M 0 0 L 100 0 L 100 100').subpaths;
    const nearest = nearestOnSubpath(subpath, { x: 40, y: 10 });
    expect(nearest).not.toBeNull();
    expect(nearest?.distance).toBeCloseTo(10, 4);
    expect(nearest?.point.x).toBeCloseTo(40, 4);
  });
});

describe('cut pitch', () => {
  it('computes sections, remainder and marks', () => {
    const [square] = parsePathData('M 0 0 L 100 0 L 100 100 L 0 100 Z').subpaths;
    const metrics = computeStripMetrics(square, 25, 0);
    expect(metrics.length).toBeCloseTo(400, 6);
    expect(metrics.sections).toBe(16);
    expect(metrics.fits).toBe(true);
    expect(metrics.marks.filter((m) => m.kind === 'seam')).toHaveLength(1);
    expect(metrics.cutCount).toBe(15);
  });

  it('fits a sample to the pitch through uniform scaling', () => {
    const sample = createSampleSubpath();
    const metrics = computeStripMetrics(sample, 25, sample.seamOffset);
    expect(metrics.length).toBeCloseTo(1325, 1);
    expect(metrics.fits).toBe(true);
    expect(metrics.waste).toBeLessThan(0.01);
  });

  it('magnet-fits the last node within the tolerance', () => {
    const [subpath] = parsePathData('M 0 0 L 101 0 L 101 50').subpaths;
    const before = flattenSubpath(subpath).length;
    expect(before).toBeCloseTo(151, 6);
    const result = magnetFitNode(subpath, subpath.nodes.length - 1, 25, 3);
    expect(result).not.toBeNull();
    expect(result?.fitted).toBe(true);
    expect(result?.length).toBeCloseTo(150, 2);
    expect(Math.abs(result?.movement ?? 0)).toBeLessThanOrEqual(3);
  });

  it('does not move a node when the correction is out of tolerance', () => {
    const [subpath] = parsePathData('M 0 0 L 101 0 L 101 50').subpaths;
    const result = magnetFitNode(subpath, subpath.nodes.length - 1, 25, 0.5);
    expect(result?.fitted).toBe(false);
  });
});

describe('holes', () => {
  it('creates one seam hole for a closed loop', () => {
    const doc = createDefaultProject();
    doc.subpaths = parsePathData('M 0 0 L 100 0 L 100 100 L 0 100 Z').subpaths;
    doc.tape.holeDiameter = 4;
    expect(computeHoles(doc)).toHaveLength(1);
  });

  it('honours the project hole mode for open paths', () => {
    const doc = createDefaultProject();
    doc.subpaths = parsePathData('M 0 0 L 100 0').subpaths;
    doc.tape.defaultHoleMode = 'start';
    expect(computeHoles(doc)).toHaveLength(1);
    doc.tape.defaultHoleMode = 'both';
    expect(computeHoles(doc)).toHaveLength(2);
  });

  it('skips holes when the mode is none', () => {
    const doc = createDefaultProject();
    doc.subpaths = parsePathData('M 0 0 L 100 0 Z').subpaths;
    doc.tape.holeDiameter = 4;
    doc.tape.defaultHoleMode = 'none';
    expect(computeHoles(doc)).toHaveLength(0);
  });
});

describe('fitting and snapping', () => {
  it('fits paths into the work area and keeps the aspect ratio', () => {
    const [square] = parsePathData('M 0 0 L 100 0 L 100 50 L 0 50 Z').subpaths;
    const fitted = fitSubpathsToArea([square], 600, 400, 0.04);
    const bounds = boundsOfSubpaths(fitted);
    expect(bounds).not.toBeNull();
    if (!bounds) return;
    expect(bounds.maxX - bounds.minX).toBeCloseTo(552, 0);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(276, 0);
    expect((bounds.minX + bounds.maxX) / 2).toBeCloseTo(0, 6);
    expect((bounds.minY + bounds.maxY) / 2).toBeCloseTo(0, 6);
  });

  it('scales to an exact length', () => {
    const [square] = parsePathData('M 0 0 L 100 0 L 100 100 L 0 100 Z').subpaths;
    const scaled = scaleSubpathToLength(square, 500);
    expect(flattenSubpath(scaled).length).toBeCloseTo(500, 4);
  });

  it('snaps to the grid and to 45 degree angles', () => {
    const grid = snapPoint({ x: 12.3, y: 4.8 }, { gridStep: 1, snapGrid: true, shift: false });
    expect(grid).toEqual({ x: 12, y: 5 });
    const angle = snapPoint(
      { x: 100, y: 3 },
      { gridStep: 0, snapGrid: false, shift: true, anchor: { x: 0, y: 0 } },
    );
    expect(angle.y).toBeCloseTo(0, 6);
    expect(angle.x).toBeCloseTo(Math.hypot(100, 3), 6);
  });

  it('keeps a translated subpath at the same length', () => {
    const [square] = parsePathData('M 0 0 L 100 0 L 100 100 L 0 100 Z').subpaths;
    const moved = translateSubpath(square, 40, -20);
    expect(flattenSubpath(moved).length).toBeCloseTo(400, 6);
  });
});

describe('project defaults and checks', () => {
  it('fills missing project fields with defaults', () => {
    const doc = normalizeProject({ name: 'Test' });
    expect(doc.name).toBe('Test');
    expect(doc.base.thickness).toBe(6);
    expect(doc.subpaths.length).toBeGreaterThan(0);
    expect(doc.tape.cutPitch).toBe(25);
  });

  it('has no blocking errors for the default project', () => {
    const doc = createDefaultProject();
    const metrics = doc.subpaths.map((sp) =>
      computeStripMetrics(sp, doc.tape.cutPitch, sp.seamOffset),
    );
    const checks = collectChecks(doc, computeHoles(doc), metrics);
    expect(checks.filter((warning) => warning.severity === 'error')).toHaveLength(0);
  });
});
