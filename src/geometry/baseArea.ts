import type { ConstructionMode, TapeSettings } from '../types/project';
import {
  areaOfFaces,
  differenceFaces,
  differenceRings,
  facesToRings,
  intersectFaces,
  orientRings,
  ringArea,
  roundedRectRing,
  strokePath,
  unionRings,
  type FacePoly,
  type Ring,
} from './clipper';
import { pointInRing } from './polyline';
import type { BuildPath, BuildRequest } from './types';

export type BaseAreaInput = Pick<BuildRequest, 'base' | 'workArea' | 'paths' | 'tapeFill'>;

/** The channel always follows the strip plus its clearance on both sides. */
export function channelWidthFor(tape: TapeSettings): number {
  return tape.width + tape.channelClearance * 2;
}

export function buildBaseFaces(request: BaseAreaInput): FacePoly[] {
  const { base, workArea, paths, tapeFill } = request;
  const constructionMode = (path: BuildPath): ConstructionMode =>
    path.kind === 'construction' ? path.constructionMode ?? 'base' : 'base';
  if (base.method === 'rect') {
    // A rectangular plate has no voids of its own, so the modifier has nothing
    // to fill or keep empty.
    return unionRings([roundedRectRing(workArea.width, workArea.height, base.rectRadius)]);
  }
  // stroke: a band along every path, optionally filled inside the loops. A
  // construction line that fills or keeps a void empty has no band of its own.
  const bands: FacePoly[] = [];
  for (const path of paths) {
    if (path.points.length < 2) continue;
    if (path.kind === 'construction' && constructionMode(path) !== 'base') continue;
    bands.push(
      ...strokePath(
        path.points.map(([x, y]) => ({ x, y })),
        base.strokeWidth,
        path.closed,
        'round',
      ),
    );
  }
  const strokeFaces = unionRings(facesToRings(bands));
  let faces = strokeFaces;
  if (base.fillClosed && strokeFaces.some((face) => face.holes.length > 0)) {
    // Fill every region the bands enclose — neighbours often close an area
    // together, so the holes of the whole stroke network are solid as well.
    faces = unionRings(orientRings(strokeFaces.map((face) => face.outer)));
  }
  if (base.fillTapeContour && tapeFill && tapeFill.length > 0) {
    // Fill the band between the two sides of the double tape only, so a closed
    // letter keeps its counter hollow instead of turning into a solid block.
    faces = unionRings([...facesToRings(faces), ...facesToRings(tapeFill)]);
  }
  return applyConstructionModifiers(faces, strokeFaces, paths, base.strokeWidth);
}

/**
 * A construction line acts on the voids it passes over, not on the area it
 * encloses: `fill` pours base into those voids, `none` keeps them empty after the
 * fill switches have run. Only enclosed voids count — the space outside the plate
 * is never affected.
 */
function applyConstructionModifiers(
  faces: FacePoly[],
  core: FacePoly[],
  paths: BuildPath[],
  strokeWidth: number,
): FacePoly[] {
  const lines = paths.filter(
    (path) =>
      path.kind === 'construction' &&
      (path.constructionMode ?? 'base') !== 'base' &&
      path.points.length >= 2,
  );
  if (lines.length === 0) return faces;
  const voids = voidRegionsOf(core);
  if (voids.length === 0) return faces;
  let result = faces;
  for (const line of lines) {
    const band = strokePath(
      line.points.map(([x, y]) => ({ x, y })),
      Math.max(strokeWidth, 0.5),
      line.closed,
      'round',
    );
    const hit = voids.filter(
      (void_) => areaOfFaces(intersectFaces([void_], band)) > 1e-6,
    );
    if (hit.length === 0) continue;
    result =
      line.constructionMode === 'fill'
        ? addMaterial(result, hit.map((void_) => void_.outer))
        : differenceFaces(result, hit);
  }
  return result;
}

/** Empty regions enclosed by the material, with the islands inside them kept out. */
function voidRegionsOf(core: FacePoly[]): FacePoly[] {
  const voids: FacePoly[] = [];
  for (const face of core) {
    for (const hole of face.holes) {
      const islands = core
        .filter((other) => other !== face && other.outer.length > 0)
        .filter((other) => pointInRing(hole, other.outer[0]))
        .map((other) => other.outer);
      voids.push(
        ...(islands.length > 0 ? differenceRings([hole], islands) : [{ outer: hole, holes: [] }]),
      );
    }
  }
  return voids;
}

/** Union extra material, matching the winding of the plate it is added to. */
function addMaterial(faces: FacePoly[], rings: Ring[]): FacePoly[] {
  const reference = faces[0]?.outer;
  const oriented = orientRings(rings).map((ring) =>
    reference && Math.sign(ringArea(ring)) !== Math.sign(ringArea(reference))
      ? [...ring].reverse()
      : ring,
  );
  return unionRings([...facesToRings(faces), ...oriented]);
}

export function buildChannelFaces(paths: BuildPath[], channelWidth: number): FacePoly[] {
  const faces: FacePoly[] = [];
  for (const path of paths) {
    if (path.kind === 'construction' || path.points.length < 2) continue;
    faces.push(
      ...strokePath(
        path.points.map(([x, y]) => ({ x, y })),
        channelWidth,
        path.closed,
        'butt',
      ),
    );
  }
  return faces;
}
