import type { BaseSettings, TapeSettings } from '../types/project';
import {
  facesToRings,
  orientRings,
  ringArea,
  roundedRectRing,
  strokePath,
  unionRings,
  type FacePoly,
} from './clipper';
import type { BuildPath, BuildRequest } from './types';

export type BaseAreaInput = Pick<BuildRequest, 'base' | 'workArea' | 'paths'>;

export function channelWidthFor(base: BaseSettings, tape: TapeSettings): number {
  return base.channelWidthMode === 'auto'
    ? tape.width + tape.channelClearance * 2
    : base.channelWidth;
}

export function buildBaseFaces(request: BaseAreaInput): FacePoly[] {
  const { base, workArea, paths } = request;
  if (base.method === 'rect') {
    const width = base.followWorkArea ? workArea.width : base.rectWidth;
    const height = base.followWorkArea ? workArea.height : base.rectHeight;
    return unionRings([roundedRectRing(width, height, base.rectRadius)]);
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
  if (base.fillTapeContour) {
    // Fill only what lies inside the laid tape: the interiors of its closed loops.
    const loops = paths
      .filter((path) => path.kind !== 'construction' && path.closed && path.points.length >= 3)
      .map((path) => path.points.map(([x, y]) => ({ x, y })));
    if (loops.length > 0) {
      // Clipper reads a clockwise ring as a hole, so keep the loops counter-clockwise.
      const rings = loops.map((ring) => (ringArea(ring) >= 0 ? ring : [...ring].reverse()));
      faces = unionRings([...facesToRings(faces), ...rings]);
    }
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
