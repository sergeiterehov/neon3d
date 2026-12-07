import type { BaseSettings, TapeSettings } from '../types/project';
import {
  facesToRings,
  orientRings,
  roundedRectRing,
  strokePath,
  unionRings,
  type FacePoly,
  type Ring,
} from './clipper';
import type { BuildPath, BuildRequest } from './types';

export type BaseAreaInput = Pick<BuildRequest, 'base' | 'workArea' | 'paths'>;

export function channelWidthFor(base: BaseSettings, tape: TapeSettings): number {
  return base.channelWidthMode === 'auto'
    ? tape.width + tape.channelClearance * 2
    : base.channelWidth;
}

/** Paths whose ends meet count as closed even when the flag is off. */
export function isClosedForFill(path: BuildPath): boolean {
  if (path.points.length < 3) return false;
  if (path.closed) return true;
  const first = path.points[0];
  const last = path.points[path.points.length - 1];
  return Math.hypot(last[0] - first[0], last[1] - first[1]) <= 1;
}

export function buildBaseFaces(request: BaseAreaInput): FacePoly[] {
  const { base, workArea, paths } = request;
  if (base.method === 'rect') {
    const width = base.followWorkArea ? workArea.width : base.rectWidth;
    const height = base.followWorkArea ? workArea.height : base.rectHeight;
    return unionRings([roundedRectRing(width, height, base.rectRadius)]);
  }
  // stroke: a band along every path, optionally filled inside closed ones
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
  if (!base.fillClosed) return unionRings(facesToRings(bands));
  // Filled: the inside of every closed path is solid, so only the outer band
  // outlines take part — band holes would cancel the fill under NonZero.
  const closedRings = paths
    .filter((path) => isClosedForFill(path))
    .map((path) => path.points.map(([x, y]) => ({ x, y })));
  const filled = unionRings(orientRings(closedRings));
  const solidRings: Ring[] = [];
  for (const face of filled) {
    solidRings.push(face.outer);
    solidRings.push(...face.holes);
  }
  return unionRings(orientRings([...bands.map((band) => band.outer), ...solidRings]));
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
