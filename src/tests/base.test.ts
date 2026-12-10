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

describe('construction path modifiers', () => {
  const construction = (mode?: 'base' | 'fill' | 'none'): BuildPath => ({
    ...square,
    id: 'build',
    closed: true,
    points: [
      [10, 10],
      [90, 10],
      [90, 90],
      [10, 90],
    ],
    kind: 'construction',
    constructionMode: mode,
  });

  const facesFor = (paths: BuildPath[], fillClosed: boolean) =>
    buildBaseFaces({
      base: strokeBase(fillClosed),
      workArea: createDefaultProject().workArea,
      paths,
    });

  it('widens the base with a band in the base mode', () => {
    const plain = areaOfFaces(facesFor([], false));
    const withBand = areaOfFaces(facesFor([construction()], false));
    expect(withBand).toBeGreaterThan(plain);
    // A 80 mm square band 10 mm wide is a thin ring, not a solid plate.
    expect(withBand - plain).toBeLessThan(80 * 80);
  });

  it('fills the whole area under the line in the fill mode', () => {
    const faces = facesFor([construction('fill')], false);
    // The enclosed 80 x 80 square plus the strip band around it.
    expect(areaOfFaces(faces)).toBeGreaterThanOrEqual(80 * 80);
    expect(faces.some((face) => face.holes.length > 0)).toBe(false);
  });

  it('keeps the void under the line when the fill switches are on', () => {
    const filled = areaOfFaces(facesFor([square], true));
    const hollow = facesFor([square, construction('none')], true);
    expect(areaOfFaces(hollow)).toBeCloseTo(filled - 80 * 80, 0);
    // The hole is a plain counter again, not a filled plate.
    expect(hollow.some((face) => face.holes.length > 0)).toBe(true);
  });

  it('fills and hollows on a rectangular plate as well', () => {
    const rect = { ...strokeBase(false), method: 'rect' as const };
    const plate = buildBaseFaces({
      base: rect,
      workArea: createDefaultProject().workArea,
      paths: [],
    });
    const solid = buildBaseFaces({
      base: rect,
      workArea: createDefaultProject().workArea,
      paths: [construction('fill')],
    });
    // Filling inside the plate adds nothing and leaves no hole behind.
    expect(areaOfFaces(solid)).toBeCloseTo(areaOfFaces(plate), 0);
    expect(solid.some((face) => face.holes.length > 0)).toBe(false);

    const punched = buildBaseFaces({
      base: rect,
      workArea: createDefaultProject().workArea,
      paths: [construction('none')],
    });
    expect(areaOfFaces(punched)).toBeCloseTo(areaOfFaces(plate) - 80 * 80, 0);
  });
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

describe('fill on a closed ring', () => {
  const circle: BuildPath = {
    id: 'circle',
    closed: true,
    points: Array.from({ length: 48 }, (_, index) => {
      const angle = (index / 48) * Math.PI * 2;
      return [Math.cos(angle) * 50, Math.sin(angle) * 50] as [number, number];
    }),
  };

  it('turns the loop into a solid disc instead of a ring', () => {
    const ring = buildBaseFaces({
      base: strokeBase(false),
      workArea: createDefaultProject().workArea,
      paths: [circle],
    });
    const solid = buildBaseFaces({
      base: strokeBase(true),
      workArea: createDefaultProject().workArea,
      paths: [circle],
    });
    const ringArea = areaOfFaces(ring);
    const solidArea = areaOfFaces(solid);
    // The band alone is ~2π·50·10, the filled disc is ~π·55².
    expect(ringArea).toBeLessThan(Math.PI * 50 * 50);
    expect(solidArea).toBeGreaterThan(Math.PI * 50 * 50);
    expect(solidArea).toBeGreaterThan(ringArea * 2);
  });
});

describe('open paths that meet', () => {
  it('fills a path whose ends coincide even without the closed flag', () => {
    const loop: BuildPath = {
      id: 'loop',
      closed: false,
      points: [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
        [0, 0.2],
      ],
    };
    const faces = buildBaseFaces({
      base: strokeBase(true),
      workArea: createDefaultProject().workArea,
      paths: [loop],
    });
    expect(areaOfFaces(faces)).toBeGreaterThan(100 * 100);
  });
});

describe('regions enclosed by several strokes', () => {
  const sides: BuildPath[] = [
    { id: 'a', closed: false, points: [[0, 0], [100, 0]] },
    { id: 'b', closed: false, points: [[100, 0], [50, 80]] },
    { id: 'c', closed: false, points: [[50, 80], [0, 0]] },
  ];

  it('fills a loop that neighbouring open paths close together', () => {
    const faces = buildBaseFaces({
      base: strokeBase(true),
      workArea: createDefaultProject().workArea,
      paths: sides,
    });
    // The band alone is ~2 900 mm²; the enclosed triangle adds its 4 000 mm².
    expect(areaOfFaces(faces)).toBeGreaterThan(4800);
  });

  it('keeps a gap between strokes that enclose nothing', () => {
    const parallel: BuildPath[] = [
      { id: 'a', closed: false, points: [[0, 0], [100, 0]] },
      { id: 'b', closed: false, points: [[0, 50], [100, 50]] },
    ];
    const faces = buildBaseFaces({
      base: strokeBase(true),
      workArea: createDefaultProject().workArea,
      paths: parallel,
    });
    expect(areaOfFaces(faces)).toBeLessThan(2200);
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
