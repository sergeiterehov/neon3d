import type { BaseSettings, TapeSettings } from '../types/project';
import {
  facesToRings,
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
  const filled = paths
    .filter((path) => path.closed && path.points.length > 2)
    .map((path) => path.points.map(([x, y]) => ({ x, y })));
  const filledRings: Ring[] = [];
  for (const face of unionRings(filled)) {
    filledRings.push(face.outer);
    filledRings.push(...face.holes);
  }
  return unionRings([...facesToRings(bands), ...filledRings]);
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
