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
import type { TapeRun } from './runs';
import { computeTapeRuns } from './runs';
import { bandsFromPaths } from './strips';
import type { BuildRequest } from './types';
import { differenceFaces, strokePath, type FacePoly as Face } from './clipper';
import { runRemainder } from '../path/remainder';

/** One tape run with its 2D preview already built, so no planner runs on the UI thread. */
export interface PlanRun {
  id: string;
  color: string;
  closed: boolean;
  /** Run centre line, for the pitch marks. */
  points: [number, number][];
  seamOffset: number;
  /** Band minus the incomplete pitch. */
  solidFaces: Face[];
  /** Dashed tail of the incomplete pitch; empty when the length is a multiple. */
  tailFaces: Face[];
}

/** Tape length and run count per path: what the panels show without the planner. */
export type PlanPathStats = Record<string, { length: number; runs: number }>;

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
  /** Tape preview per run: the 2D view only has to triangulate these. */
  runs: PlanRun[];
  /** Aggregated per path, so no panel has to run the planner on the UI thread. */
  pathStats: PlanPathStats;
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
  // The request already resolved the tape runs; reuse them instead of planning again.
  const tapeRuns = computeTapeRuns(doc).runs;
  return {
    revision,
    baseFaces,
    channelFaces,
    holes: request.holes,
    cut: request.cutPlan ?? null,
    frameRing: request.cutPlan?.frameRing ?? buildCutFaces(request, doc.frame).frameRing,
    checks,
    runs: runPreviews(tapeRuns, doc),
    pathStats: pathStatsOf(tapeRuns),
  };
}

function pathStatsOf(runs: TapeRun[]): PlanPathStats {
  const stats: PlanPathStats = {};
  for (const run of runs) {
    for (const pathId of run.pathIds) {
      const row = stats[pathId] ?? { length: 0, runs: 0 };
      row.length += run.length;
      row.runs += 1;
      stats[pathId] = row;
    }
  }
  return stats;
}

/** Tape length and piece count of one path, mirroring `runStats`. */
export function pathTapeStats(
  plan: PlanPayload | null,
  pathId: string,
): { length: number; count: number } {
  const row = plan?.pathStats[pathId];
  return { length: row?.length ?? 0, count: Math.max(1, row?.runs ?? 0) };
}

/** Band and dashed tail of every run, built where the planner already runs. */
function runPreviews(runs: TapeRun[], doc: ProjectDoc): PlanRun[] {
  const width = channelWidthFor(doc.base, doc.tape);
  return runs.map((run) => {
    const band = strokePath(run.points, width, run.closed, 'butt');
    const remainder = runRemainder(
      run.points,
      run.closed,
      doc.tape.cutPitch,
      run.seamOffset,
      2,
      doc.tape.cutTolerance,
    );
    const tail =
      remainder && remainder.points.length >= 2
        ? strokePath(remainder.points, width, false, 'butt')
        : [];
    return {
      id: run.id,
      color: run.color,
      closed: run.closed,
      points: run.points.map((point) => [point.x, point.y] as [number, number]),
      seamOffset: run.seamOffset,
      solidFaces: tail.length > 0 ? differenceFaces(band, tail) : band,
      tailFaces: tail,
    };
  });
}
