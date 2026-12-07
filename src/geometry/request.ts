import type { ProjectDoc } from '../types/project';
import { flattenSubpath } from '../path/segments';
import { computeHoles } from '../path/strip';
import type { BuildPath, BuildRequest } from './types';
import { channelWidthFor } from './baseArea';
import { bandsFromPaths, pointInFaces, trimBandsPerPath } from './strips';
import type { FacePoly } from './clipper';
import { buildCutFaces, createCutPlan } from './cuts';

export function createBuildRequest(doc: ProjectDoc, tolerance = 0.03): BuildRequest {
  const paths: BuildPath[] = doc.subpaths
    .map((subpath) => {
      const flat = flattenSubpath(subpath, tolerance);
      let points: [number, number][] = flat.points.map((p) => [p.x, p.y]);
      if (subpath.closed && points.length > 1) {
        const first = points[0];
        const last = points[points.length - 1];
        if (Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6) {
          points = points.slice(0, -1);
        }
      }
      return {
        id: subpath.id,
        closed: subpath.closed,
        points,
        kind: (subpath.kind === 'construction' ? 'construction' : 'strip') as
          | 'strip'
          | 'construction',
      };
    })
    .filter((path) => path.points.length >= 2);
  let holes = computeHoles(doc);
  let channelFaces: FacePoly[] | undefined;
  if (doc.stripAutoSplit) {
    const stripPaths = paths.filter((path) => path.kind !== 'construction');
    const bands = bandsFromPaths(stripPaths, channelWidthFor(doc.base, doc.tape));
    const perPath = trimBandsPerPath(bands);
    const byId = new Map(bands.map((band, index) => [band.id, perPath[index]]));
    channelFaces = perPath.flat();
    holes = holes.filter((hole) => {
      const faces = byId.get(hole.subpathId);
      return !faces || pointInFaces(faces, hole);
    });
  }
  const request: BuildRequest = {
    workArea: doc.workArea,
    base: doc.base,
    tape: doc.tape,
    frame: doc.frame,
    paths,
    holes,
    channelFaces,
  };
  if (doc.cut.enabled) {
    const { baseFaces, frameRing } = buildCutFaces(request, doc.frame);
    request.cutPlan = createCutPlan(doc, request, baseFaces, frameRing);
  }
  return request;
}

export function geometryRequestKey(request: BuildRequest): string {
  return JSON.stringify(request);
}
