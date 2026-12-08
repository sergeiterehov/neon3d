import { describe, expect, it } from 'vitest';
import { splitRemainderLine, stripRemainder } from '../path/remainder';
import type { Subpath } from '../types/project';

const openPath = (length: number): Subpath => ({
  id: 'p1',
  nodes: [
    { x: 0, y: 0 },
    { x: length, y: 0 },
  ],
  closed: false,
  seamOffset: 0,
});

const closedPath = (length: number): Subpath => ({
  id: 'p2',
  nodes: [
    { x: 0, y: 0 },
    { x: length, y: 0 },
    { x: length, y: 10 },
    { x: 0, y: 10 },
  ],
  closed: true,
  seamOffset: 0,
});

describe('strip remainder', () => {
  it('finds the tail of an open path after the last cut', () => {
    const remainder = stripRemainder(openPath(104), 25);
    expect(remainder?.tail).toBeCloseTo(4, 5);
    expect(remainder?.points[0].x).toBeCloseTo(100, 5);
    expect(remainder?.points.at(-1)?.x).toBeCloseTo(104, 5);
  });

  it('has no tail when the length is a multiple of the pitch', () => {
    expect(stripRemainder(openPath(100), 25)).toBeNull();
  });

  it('wraps the tail of a closed loop back to the seam', () => {
    // Perimeter is 204 + 10 + 204 + 10 = 428, so 8 pitches of 50 leave 28 mm.
    const remainder = stripRemainder(closedPath(204), 50);
    expect(remainder?.tail).toBeCloseTo(28, 5);
    const first = remainder?.points[0];
    expect(first?.x).toBeCloseTo(18, 4);
    expect(first?.y).toBeCloseTo(10, 4);
    const last = remainder?.points.at(-1);
    expect(last?.x).toBeCloseTo(0, 4);
    expect(last?.y).toBeCloseTo(0, 4);
  });

  it('splits the sampled line into a solid part and a dashed tail', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 104, y: 0 },
    ];
    const split = splitRemainderLine(points, false, 100, 4);
    expect(split.solid).toHaveLength(1);
    expect(split.solid[0].at(-1)?.x).toBeCloseTo(100, 5);
    expect(split.dashed).toHaveLength(1);
    expect(split.dashed[0]).toHaveLength(2);
    expect(split.dashed[0][1].x).toBeCloseTo(104, 5);
  });

  it('splits a wrapped tail into two dashed pieces', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 10 },
      { x: 0, y: 10 },
    ];
    // Perimeter is 220: from 216 the 6 mm tail runs past the seam and wraps.
    const split = splitRemainderLine(points, true, 216, 6);
    expect(split.dashed).toHaveLength(2);
    expect(split.solid).toHaveLength(1);
    expect(split.solid[0][0].x).toBeCloseTo(2, 5);
  });
});
