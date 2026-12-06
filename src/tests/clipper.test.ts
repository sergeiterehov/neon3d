import { describe, expect, it } from 'vitest';
import {
  areaOfFaces,
  differenceFaces,
  facesToRings,
  insetFaces,
  ringArea,
  roundedRectRing,
  strokePath,
  unionRings,
} from '../geometry/clipper';

describe('2D polygon helpers', () => {
  it('builds a rounded rectangle with the expected area', () => {
    const ring = roundedRectRing(100, 60, 5);
    const area = Math.abs(ringArea(ring));
    const expected = 100 * 60 - (4 - Math.PI) * 25;
    expect(Math.abs(area - expected)).toBeLessThan(2);
  });

  it('strokes an open path with round caps', () => {
    const faces = strokePath(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      10,
      false,
      'round',
    );
    const area = areaOfFaces(faces);
    expect(Math.abs(area - (100 * 10 + Math.PI * 25))).toBeLessThan(2);
    const rings = facesToRings(faces);
    const xs = rings.flat().map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(-5, 1);
    expect(Math.max(...xs)).toBeCloseTo(105, 1);
  });

  it('strokes a closed path into a band with a hole', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const faces = strokePath(square, 10, true, 'round');
    expect(faces.length).toBe(1);
    expect(faces[0].holes.length).toBe(1);
    expect(Math.abs(areaOfFaces(faces) - 4000)).toBeLessThan(30);
  });

  it('insets a face and shrinks it', () => {
    const rect = unionRings([
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 60 },
        { x: 0, y: 60 },
      ],
    ]);
    expect(areaOfFaces(rect)).toBeCloseTo(6000, 3);
    const inset = insetFaces(rect, 5);
    const area = areaOfFaces(inset);
    expect(area).toBeGreaterThan(4000);
    expect(area).toBeLessThan(4800);
  });

  it('subtracts one face set from another', () => {
    const outer = unionRings([roundedRectRing(100, 100, 0)]);
    const inner = unionRings([roundedRectRing(40, 40, 0)]);
    const diff = differenceFaces(outer, inner);
    expect(areaOfFaces(diff)).toBeCloseTo(10000 - 1600, 0);
    expect(diff[0]?.holes.length).toBe(1);
  });
});
