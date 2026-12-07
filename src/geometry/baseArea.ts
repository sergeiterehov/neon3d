import type { BaseSettings, TapeSettings } from '../types/project';
import {
  facesToRings,
  orientRings,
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
  if (!base.fillClosed) return strokeFaces;
  if (!strokeFaces.some((face) => face.holes.length > 0)) return strokeFaces;
  // Fill every region the bands enclose — neighbours often close an area
  // together, so the holes of the whole stroke network are solid as well.
  return unionRings(orientRings(strokeFaces.map((face) => face.outer)));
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
