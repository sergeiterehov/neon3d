import { describe, expect, it } from 'vitest';
import { countOversizedPieces, pieceBedFit, usableBed } from '../geometry/pieces';
import type { PiecePayload } from '../geometry/types';
import type { CutSettings } from '../types/project';

const printer: CutSettings['printer'] = { bedX: 240, bedY: 240, bedZ: 240 };

const piece = (id: string, width: number, depth: number, height = 6): PiecePayload => ({
  id,
  label: id,
  bbox: { min: [0, 0, 0], max: [width, depth, height] },
});

describe('piece bed fit', () => {
  it('uses the whole bed', () => {
    expect(usableBed(printer)).toEqual({ x: 240, y: 240, z: 240 });
  });

  it('reports a fitting piece', () => {
    const fit = pieceBedFit(piece('a', 200, 150), printer);
    expect(fit.fits).toBe(true);
    expect(fit.excess).toBe(0);
  });

  it('reports the overshoot on the widest axis', () => {
    const fit = pieceBedFit(piece('b', 250, 260), printer);
    expect(fit.fits).toBe(false);
    expect(fit.overX).toBeCloseTo(10, 6);
    expect(fit.overY).toBeCloseTo(20, 6);
    expect(fit.excess).toBeCloseTo(20, 6);
  });

  it('counts pieces that are too tall for the bed', () => {
    const tall = piece('tall', 100, 100, 260);
    expect(pieceBedFit(tall, printer).overZ).toBeCloseTo(20, 6);
    expect(countOversizedPieces([piece('a', 200, 150), tall], printer)).toBe(1);
    expect(countOversizedPieces(undefined, printer)).toBe(0);
  });
});
