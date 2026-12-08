import { describe, expect, it } from 'vitest';
import { computeStripMetrics } from '../path/strip';
import { stripRemainder } from '../path/remainder';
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

describe('cut tolerance', () => {
  it('counts a length within the tolerance as a whole number of pitches', () => {
    const short = computeStripMetrics(openPath(99.8), 25, 0, 0.5);
    expect(short.fits).toBe(true);
    expect(short.remainder).toBeCloseTo(-0.2, 5);
    expect(stripRemainder(openPath(99.8), 25, 0, 2, 0.5)).toBeNull();

    const long = computeStripMetrics(openPath(100.4), 25, 0, 0.5);
    expect(long.fits).toBe(true);
    expect(stripRemainder(openPath(100.4), 25, 0, 2, 0.5)).toBeNull();
  });

  it('still flags a length that misses the pitch by more than the tolerance', () => {
    const metrics = computeStripMetrics(openPath(101), 25, 0, 0.5);
    expect(metrics.fits).toBe(false);
    expect(stripRemainder(openPath(101), 25, 0, 2, 0.5)?.tail).toBeCloseTo(1, 5);
  });

  it('keeps the default strict behaviour without a tolerance', () => {
    expect(computeStripMetrics(openPath(99.8), 25).fits).toBe(false);
  });
});
