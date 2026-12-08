import type { Subpath } from '../types/project';
import { flattenSubpath } from '../path/segments';
import {
  areaOfFaces,
  differenceFaces,
  facesToRings,
  intersectFaces,
  strokePath,
  unionRings,
  type FacePoly,
} from './clipper';
import type { BuildPath } from './types';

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

export function bandsFromSubpaths(
  subpaths: Subpath[],
  width: number,
  tolerance = 0.15,
): StripBand[] {
  const bands: StripBand[] = [];
  for (const subpath of subpaths) {
    const flat = flattenSubpath(subpath, tolerance);
    const band = bandFromPoints(
      subpath.id,
      flat.points.map((point) => ({ x: point.x, y: point.y })),
      subpath.closed,
      width,
    );
    if (band) bands.push(band);
  }
  return bands;
}

/** Overlaps of strip bands in document (creation) order. */
export function findStripOverlaps(bands: StripBand[], minArea = 0.5): FacePoly[] {
  const overlaps: FacePoly[] = [];
  for (let i = 0; i < bands.length; i += 1) {
    for (let j = i + 1; j < bands.length; j += 1) {
      if (!bands[i].faces.length || !bands[j].faces.length) continue;
      const common = intersectFaces(bands[i].faces, bands[j].faces);
      for (const face of common) {
        if (areaOfFaces([face]) >= minArea) overlaps.push(face);
      }
    }
  }
  return overlaps.length > 0 ? unionRings(facesToRings(overlaps)) : [];
}

/**
 * Keep the first strip intact and cut every later strip by the union of all
 * earlier strips. A later strip may be partly trimmed or split into pieces.
 * Faces are returned per input band so holes can be checked per strip.
 */
export function trimBandsPerPath(bands: StripBand[]): FacePoly[][] {
  const result: FacePoly[][] = [];
  let earlier: FacePoly[] = [];
  for (const band of bands) {
    if (!band.faces.length) {
      result.push([]);
      continue;
    }
    const trimmed = earlier.length > 0 ? differenceFaces(band.faces, earlier) : band.faces;
    result.push(trimmed);
    earlier =
      earlier.length > 0
        ? unionRings([...facesToRings(earlier), ...facesToRings(band.faces)])
        : band.faces;
  }
  return result;
}

/**
 * How many tape pieces each path needs: one per path, and more when auto-split cuts a
 * path into separate pieces at crossings with earlier ones.
 */
export function stripSegmentCounts(
  subpaths: Subpath[],
  width: number,
  autoSplit: boolean,
  tolerance = 0.2,
): Map<string, number> {
  const strips = subpaths.filter((subpath) => subpath.kind !== 'construction');
  const counts = new Map<string, number>();
  if (!autoSplit) {
    for (const subpath of strips) counts.set(subpath.id, 1);
    return counts;
  }
  const bands = bandsFromSubpaths(strips, width, tolerance);
  const trimmed = trimBandsPerPath(bands);
  bands.forEach((band, index) => {
    counts.set(band.id, Math.max(1, trimmed[index]?.length ?? 1));
  });
  return counts;
}

export function trimStripBands(bands: StripBand[]): FacePoly[] {
  return trimBandsPerPath(bands).flat();
}

/** Point containment used to drop wire holes that fall into a trimmed area. */
export function pointInFaces(faces: FacePoly[], point: { x: number; y: number }): boolean {
  const inRing = (ring: { x: number; y: number }[]): boolean => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[i];
      const b = ring[j];
      if (
        a.y > point.y !== b.y > point.y &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || 1e-12) + a.x
      ) {
        inside = !inside;
      }
    }
    return inside;
  };
  for (const face of faces) {
    if (face.outer.length < 3 || !inRing(face.outer)) continue;
    if (face.holes.some((hole) => hole.length >= 3 && inRing(hole))) continue;
    return true;
  }
  return false;
}
