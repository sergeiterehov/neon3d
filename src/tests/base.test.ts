import { describe, expect, it } from 'vitest';
import { buildBaseFaces } from '../geometry/baseArea';
import { areaOfFaces } from '../geometry/clipper';
import { createDefaultProject, normalizeProject } from '../lib/defaults';
import type { BuildPath } from '../geometry/types';
import type { BaseSettings, ProjectDoc } from '../types/project';

const square: BuildPath = {
  id: 'square',
  closed: true,
  points: [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ],
};

const strokeBase = (fillClosed: boolean): BaseSettings => ({
  ...createDefaultProject().base,
  method: 'stroke',
  strokeWidth: 10,
  fillClosed,
});

describe('stroke base with closed fill', () => {
  it('leaves the inside empty without the fill flag', () => {
    const faces = buildBaseFaces({
      base: strokeBase(false),
      workArea: createDefaultProject().workArea,
      paths: [square],
    });
    const area = areaOfFaces(faces);
    // A 100 mm square band 10 mm wide is well under the filled area.
    expect(area).toBeGreaterThan(0);
    expect(area).toBeLessThan(100 * 100);
  });

  it('fills closed paths when the flag is on', () => {
    const faces = buildBaseFaces({
      base: strokeBase(true),
      workArea: createDefaultProject().workArea,
      paths: [square],
    });
    const area = areaOfFaces(faces);
    expect(area).toBeGreaterThanOrEqual(100 * 100);
  });

  it('keeps open paths as bands when the flag is on', () => {
    const open: BuildPath = { id: 'line', closed: false, points: [[0, 0], [100, 0]] };
    const faces = buildBaseFaces({
      base: strokeBase(true),
      workArea: createDefaultProject().workArea,
      paths: [open],
    });
    const area = areaOfFaces(faces);
    expect(area).toBeGreaterThan(900);
    expect(area).toBeLessThan(1200);
  });
});

describe('legacy contour base', () => {
  it('migrates to stroke with the fill flag', () => {
    const legacy = { ...createDefaultProject(), base: { method: 'contour', contourOffset: 4 } };
    const doc = normalizeProject(legacy as unknown as ProjectDoc);
    expect(doc.base.method).toBe('stroke');
    expect(doc.base.fillClosed).toBe(true);
  });
});
