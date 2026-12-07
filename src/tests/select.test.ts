import { describe, expect, it } from 'vitest';
import { rectOf, subpathInBox } from '../path/select';
import type { Subpath } from '../types/project';

const square: Subpath = {
  id: 'square',
  closed: true,
  seamOffset: 0,
  nodes: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ],
};

describe('box selection', () => {
  it('window keeps only paths fully inside the rectangle', () => {
    expect(subpathInBox(square, rectOf({ x: -10, y: -10 }, { x: 110, y: 110 }), 'window')).toBe(true);
    expect(subpathInBox(square, rectOf({ x: -10, y: -10 }, { x: 60, y: 60 }), 'window')).toBe(false);
  });

  it('crossing keeps paths the rectangle touches', () => {
    const box = rectOf({ x: -10, y: -10 }, { x: 60, y: 60 });
    expect(subpathInBox(square, box, 'crossing')).toBe(true);
    expect(subpathInBox(square, rectOf({ x: 120, y: 120 }, { x: 140, y: 140 }), 'crossing')).toBe(false);
  });

  it('crossing catches a segment that passes through the box', () => {
    // The top edge crosses the box, but no vertex of the square is inside it.
    const box = rectOf({ x: 40, y: -10 }, { x: 60, y: 10 });
    expect(subpathInBox(square, box, 'crossing')).toBe(true);
    expect(subpathInBox(square, box, 'window')).toBe(false);
  });

  it('ignores a box that sits entirely inside a path', () => {
    const box = rectOf({ x: 40, y: 40 }, { x: 60, y: 60 });
    expect(subpathInBox(square, box, 'crossing')).toBe(false);
  });
});
