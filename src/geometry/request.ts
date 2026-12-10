import type { BuildHole, ProjectDoc } from '../types/project';
import { flattenSubpath } from '../path/segments';
import type { BuildPath, BuildRequest } from './types';
import { computeTapeRuns } from './runs';
import { buildCutFaces, createCutPlan } from './cuts';

/** Paths drawn in the document, flattened for the builder. */
function drawnPaths(doc: ProjectDoc, tolerance: number): BuildPath[] {
  return doc.subpaths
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
        constructionMode: subpath.constructionMode,
      };
    })
    .filter((path) => path.points.length >= 2);
}

export function createBuildRequest(doc: ProjectDoc, tolerance = 0.03): BuildRequest {
  const runs = computeTapeRuns(doc);
  // The tape always follows resolved runs: crossings are cut by object order, so
  // the channel and the plate are built from the runs rather than from the paths.
  const paths: BuildPath[] = runs.runs.length ? runs.paths : drawnPaths(doc, tolerance);
  const holes: BuildHole[] = runs.runs.length ? runs.holes : [];

  const request: BuildRequest = {
    workArea: doc.workArea,
    base: doc.base,
    tape: doc.tape,
    frame: doc.frame,
    paths,
    holes,
    tapeFill: runs.fill,
  };
  if (doc.cut.enabled) {
    const { baseFaces, frameRing } = buildCutFaces(request, doc.frame);
    request.cutPlan = createCutPlan(doc, request, baseFaces, frameRing);
  }
  return request;
}
