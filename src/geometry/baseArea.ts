import type { BaseSettings, BuildWarning, TapeSettings } from '../types/project';
import {
  facesToRings,
  outsetFaces,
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

export function buildBaseFaces(
  request: BaseAreaInput,
  warnings: BuildWarning[] = [],
): FacePoly[] {
  const { base, workArea, paths } = request;
  if (base.method === 'rect') {
    const width = base.followWorkArea ? workArea.width : base.rectWidth;
    const height = base.followWorkArea ? workArea.height : base.rectHeight;
    return unionRings([roundedRectRing(width, height, base.rectRadius)]);
  }
  if (base.method === 'stroke') {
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
    return unionRings(facesToRings(bands));
  }
  // contour: fill closed paths and grow outwards
  const closed = paths.filter((p) => p.closed);
  if (closed.length < paths.length) {
    warnings.push({
      code: 'openContourIgnored',
      severity: 'warning',
      message: 'Contour base mode ignores open subpaths',
    });
  }
  if (closed.length === 0) return [];
  const filled = unionRings(closed.map((p) => p.points.map(([x, y]) => ({ x, y }))));
  return base.contourOffset > 0 ? outsetFaces(filled, base.contourOffset) : filled;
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
