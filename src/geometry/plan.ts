import type { BuildHole, BuildWarning, ProjectDoc } from '../types/project';
import type { StripMetrics } from '../path/strip';
import { computeStripMetrics } from '../path/strip';
import { isOutlinePath } from '../path/route';
import { buildBaseFaces, channelWidthFor } from './baseArea';
import { buildCutFaces } from './cuts';
import { collectChecks } from './checks';
import type { FacePoly } from './clipper';
import type { CutPlan } from './cuts';
import { createBuildRequest } from './request';
import { bandsFromPaths, findStripOverlaps, trimStripBands } from './strips';
import type { BuildRequest } from './types';

/** Everything the 2D editor needs from the worker for one document revision. */
export interface PlanPayload {
  revision: number;
  baseFaces: FacePoly[];
  channelFaces: FacePoly[];
  overlaps: FacePoly[];
  holes: BuildHole[];
  cut: CutPlan | null;
  /** Frame ring, so the UI can search dovetail parameters for a seam. */
  frameRing: FacePoly[];
  checks: BuildWarning[];
}

const revisionCache = new WeakMap<object, number>();
let nextRevision = 1;

/** Stable revision per document object; every store mutation creates a new object. */
export function docRevision(doc: ProjectDoc): number {
  const known = revisionCache.get(doc);
  if (known) return known;
  revisionCache.set(doc, nextRevision);
  return nextRevision++;
}

export function createPlan(
  doc: ProjectDoc,
  revision: number,
  request: BuildRequest = createBuildRequest(doc),
): PlanPayload {
  const baseFaces = buildBaseFaces(request);
  const strips = request.paths.filter((path) => path.kind !== 'construction');
  const bands = bandsFromPaths(strips, channelWidthFor(doc.base, doc.tape));
  const own = bands.filter((band) => !band.id.startsWith('run:'));
  const trimmedOwn = doc.stripAutoSplit ? trimStripBands(own) : [];
  const channelFaces = doc.stripAutoSplit
    ? [...trimmedOwn, ...bands.filter((band) => band.id.startsWith('run:')).flatMap((band) => band.faces)]
    : bands.flatMap((band) => band.faces);
  // Outline runs already resolve their crossings by colour priority.
  const overlaps = doc.stripAutoSplit ? [] : findStripOverlaps(own);
  // Pitch metrics make no sense for a path routed as an outline.
  const metrics: (StripMetrics | null)[] = doc.subpaths.map((subpath) =>
    isOutlinePath(doc, subpath)
      ? null
      : computeStripMetrics(subpath, doc.tape.cutPitch, subpath.seamOffset, doc.tape.cutTolerance),
  );
  const checks = collectChecks(doc, request.holes, metrics);
  return {
    revision,
    baseFaces,
    channelFaces,
    overlaps,
    holes: request.holes,
    cut: request.cutPlan ?? null,
    frameRing: request.cutPlan?.frameRing ?? buildCutFaces(request, doc.frame).frameRing,
    checks,
  };
}
