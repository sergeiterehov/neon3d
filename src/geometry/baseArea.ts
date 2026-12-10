import type { ConstructionMode, TapeSettings } from '../types/project';
import {
  differenceFaces,
  facesToRings,
  orientRings,
  ringArea,
  roundedRectRing,
  strokePath,
  unionRings,
  type FacePoly,
} from './clipper';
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
  let faces: FacePoly[];
  if (base.method === 'rect') {
    faces = unionRings([roundedRectRing(workArea.width, workArea.height, base.rectRadius)]);
  } else {
    // stroke: a band along every path, optionally filled inside the loops. A
    // construction line that fills or hollows an area has no band of its own.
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
    faces = strokeFaces;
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
  }
  return applyConstructionModifiers(faces, paths);
}

/**
 * A construction line either fills the area it encloses or keeps it hollow: the
 * fill switch turns every void under the line solid, `none` carves the void back
 * out after the fill switches have run. Only closed areas count — the gap that
 * opens outside the line is never filled.
 */
function applyConstructionModifiers(faces: FacePoly[], paths: BuildPath[]): FacePoly[] {
  const ringsOf = (mode: ConstructionMode) =>
    paths
      .filter(
        (path) =>
          path.kind === 'construction' &&
          (path.constructionMode ?? 'base') === mode &&
          path.points.length >= 3,
      )
      .map((path) => path.points.map(([x, y]) => ({ x, y })));
  const filled = ringsOf('fill');
  const hollow = ringsOf('none');
  if (filled.length === 0 && hollow.length === 0) return faces;
  let result = faces;
  if (filled.length > 0) {
    // The fill only adds material: match the winding of the plate, otherwise the
    // non-zero union would subtract the overlap and punch a hole instead.
    const reference = result[0]?.outer;
    const rings = orientRings(filled);
    const oriented = reference
      ? rings.map((ring) =>
          Math.sign(ringArea(ring)) === Math.sign(ringArea(reference))
            ? ring
            : [...ring].reverse(),
        )
      : rings;
    result = unionRings([...facesToRings(result), ...oriented]);
  }
  if (hollow.length > 0) {
    result = differenceFaces(result, unionRings(orientRings(hollow)));
  }
  return result;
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
