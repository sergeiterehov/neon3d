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
import { bandsFromPaths } from './strips';
import type { BuildRequest } from './types';

/** Everything the 2D editor needs from the worker for one document revision. */
export interface PlanPayload {
  revision: number;
  baseFaces: FacePoly[];
  channelFaces: FacePoly[];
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

/**
 * Keeps the counter ahead of what the stores already show: they drop a plan or a
 * build that is older than the displayed one, so a reloaded module (hot reload)
 * must not hand out revisions below the stored plan.
 */
export function seedRevision(min: number): void {
  if (Number.isFinite(min) && nextRevision <= min) nextRevision = Math.floor(min) + 1;
}

export function createPlan(
  doc: ProjectDoc,
  revision: number,
  request: BuildRequest = createBuildRequest(doc),
): PlanPayload {
  const baseFaces = buildBaseFaces(request);
  // The request already carries resolved tape runs, so the channel is a plain
  // stroke of them: crossings are cut by object order, never overlapping.
  const strips = request.paths.filter((path) => path.kind !== 'construction');
  const channelFaces = bandsFromPaths(strips, channelWidthFor(doc.base, doc.tape)).flatMap(
    (band) => band.faces,
  );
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
    holes: request.holes,
    cut: request.cutPlan ?? null,
    frameRing: request.cutPlan?.frameRing ?? buildCutFaces(request, doc.frame).frameRing,
    checks,
  };
}
