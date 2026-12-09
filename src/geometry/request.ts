import type { BuildHole, ProjectDoc } from '../types/project';
import { flattenSubpath } from '../path/segments';
import { computeHoles } from '../path/strip';
import { isOutlinePath } from '../path/route';
import type { BuildPath, BuildRequest } from './types';
import { channelWidthFor } from './baseArea';
import { bandsFromPaths, pointInFaces, trimBandsPerPath } from './strips';
import type { FacePoly } from './clipper';
import { buildCutFaces, createCutPlan } from './cuts';
import { computeOutlineRuns } from './runs';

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
      };
    })
    .filter((path) => path.points.length >= 2);
}

export function createBuildRequest(doc: ProjectDoc, tolerance = 0.03): BuildRequest {
  const drawn = drawnPaths(doc, tolerance);
  const outline = computeOutlineRuns(doc);
  const outlineIds = new Set(outline.outlinePathIds);

  // Outline paths hand their geometry to the runs: only the remaining paths keep
  // their own channel. Construction paths are already part of the runs payload.
  const paths: BuildPath[] = outline.runs.length
    ? [...drawn.filter((path) => !outlineIds.has(path.id) && path.kind !== 'construction'), ...outline.paths]
    : drawn;

  let holes: BuildHole[];
  if (outline.runs.length) {
    const centred: ProjectDoc = {
      ...doc,
      subpaths: doc.subpaths.filter((subpath) => !isOutlinePath(doc, subpath)),
    };
    holes = [...computeHoles(centred), ...outline.holes];
  } else {
    holes = computeHoles(doc);
  }

  let channelFaces: FacePoly[] | undefined;
  if (doc.stripAutoSplit) {
    const width = channelWidthFor(doc.base, doc.tape);
    const stripPaths = paths.filter((path) => path.kind !== 'construction');
    const bands = bandsFromPaths(stripPaths, width);
    // Crossings between outline runs are already resolved by colour priority.
    const own = bands.filter((band) => !band.id.startsWith('run:'));
    const trimmed = trimBandsPerPath(own);
    const byId = new Map<string, FacePoly[]>();
    own.forEach((band, index) => byId.set(band.id, trimmed[index] ?? []));
    for (const band of bands) {
      if (band.id.startsWith('run:')) byId.set(band.id, band.faces);
    }
    channelFaces = [...byId.values()].flat();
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
