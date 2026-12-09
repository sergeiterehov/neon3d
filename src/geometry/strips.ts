import type { BuildPath } from './types';
import { strokePath, type FacePoly } from './clipper';

export interface StripBand {
  id: string;
  faces: FacePoly[];
}

function bandFromPoints(
  id: string,
  points: { x: number; y: number }[],
  closed: boolean,
  width: number,
): StripBand | null {
  if (points.length < 2 || width <= 0) return null;
  let ring = points;
  if (closed && ring.length > 1) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (Math.abs(first.x - last.x) < 1e-6 && Math.abs(first.y - last.y) < 1e-6) {
      ring = ring.slice(0, -1);
    }
  }
  if (ring.length < 2) return null;
  return { id, faces: strokePath(ring, width, closed, 'butt') };
}

export function bandsFromPaths(paths: BuildPath[], width: number): StripBand[] {
  const bands: StripBand[] = [];
  for (const path of paths) {
    const band = bandFromPoints(
      path.id,
      path.points.map(([x, y]) => ({ x, y })),
      path.closed,
      width,
    );
    if (band) bands.push(band);
  }
  return bands;
}
