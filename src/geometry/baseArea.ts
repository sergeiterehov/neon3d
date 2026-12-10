import type { TapeSettings } from '../types/project';
import {
  facesToRings,
  orientRings,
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
  if (base.method === 'rect') {
    return unionRings([roundedRectRing(workArea.width, workArea.height, base.rectRadius)]);
  }
  // stroke: a band along every path, optionally filled inside the loops
  const bands: FacePoly[] = [];
  for (const path of paths) {
    if (path.points.length < 2) continue;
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
  return faces;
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
