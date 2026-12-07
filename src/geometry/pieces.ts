import type { CutSettings } from '../types/project';
import type { PiecePayload } from './types';

export interface PieceBedFit {
  fits: boolean;
  /** Oversize on each axis in mm; 0 when the piece fits. */
  overX: number;
  overY: number;
  overZ: number;
  /** Largest oversize in mm — the value shown in the pieces list. */
  excess: number;
  width: number;
  depth: number;
  height: number;
}

export type PrinterBed = CutSettings['printer'];

/** Usable bed size after the safety margin on both sides. */
export function usableBed(printer: PrinterBed): { x: number; y: number; z: number } {
  return {
    x: Math.max(1, printer.bedX - printer.margin * 2),
    y: Math.max(1, printer.bedY - printer.margin * 2),
    z: Math.max(1, printer.bedZ),
  };
}

/** Compare one printed piece with the print bed. */
export function pieceBedFit(piece: PiecePayload, printer: PrinterBed): PieceBedFit {
  const bbox = piece.bbox;
  const bed = usableBed(printer);
  if (!bbox) {
    return {
      fits: true,
      overX: 0,
      overY: 0,
      overZ: 0,
      excess: 0,
      width: 0,
      depth: 0,
      height: 0,
    };
  }
  const width = Math.abs(bbox.max[0] - bbox.min[0]);
  const depth = Math.abs(bbox.max[1] - bbox.min[1]);
  const height = Math.abs(bbox.max[2] - bbox.min[2]);
  const overX = Math.max(0, width - bed.x);
  const overY = Math.max(0, depth - bed.y);
  const overZ = Math.max(0, height - bed.z);
  const excess = Math.max(overX, overY, overZ);
  return { fits: excess <= 1e-6, overX, overY, overZ, excess, width, depth, height };
}

/** How many pieces do not fit the bed. */
export function countOversizedPieces(pieces: PiecePayload[] | undefined, printer: PrinterBed): number {
  if (!pieces?.length) return 0;
  return pieces.filter((piece) => !pieceBedFit(piece, printer).fits).length;
}
