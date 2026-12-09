import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '../lib/defaults';
import { computeOutlineRuns, runStats } from '../geometry/runs';
import { createBuildRequest } from '../geometry/request';
import { createPlan } from '../geometry/plan';
import type { ProjectDoc, Subpath } from '../types/project';

const line = (
  id: string,
  a: { x: number; y: number },
  b: { x: number; y: number },
  extra: Partial<Subpath> = {},
): Subpath => ({
  id,
  closed: false,
  seamOffset: 0,
  nodes: [a, b],
  ...extra,
});

const ring = (id: string, r: number, extra: Partial<Subpath> = {}): Subpath => {
  const k = r * 0.5523;
  return {
    id,
    closed: true,
    seamOffset: 0,
    nodes: [
      { x: r, y: 0, in: { x: r, y: -k }, out: { x: r, y: k } },
      { x: 0, y: r, in: { x: k, y: r }, out: { x: -k, y: r } },
      { x: -r, y: 0, in: { x: -r, y: k }, out: { x: -r, y: -k } },
      { x: 0, y: -r, in: { x: -k, y: -r }, out: { x: k, y: -r } },
    ],
    ...extra,
  };
};

function doc(subpaths: Subpath[], size = 10): ProjectDoc {
  const base = createDefaultProject();
  return {
    ...base,
    subpaths,
    tape: { ...base.tape, routeMode: 'outline', outlineSize: size },
  };
}

describe('outline tape runs', () => {
  it('wraps an open path in one loop of the expected length', () => {
    const runs = computeOutlineRuns(doc([line('a', { x: -50, y: 0 }, { x: 50, y: 0 })]));
    expect(runs.runs).toHaveLength(1);
    const [run] = runs.runs;
    expect(run.closed).toBe(true);
    // 2 × 100 mm straight sides plus two round caps of radius 10.
    expect(run.length).toBeCloseTo(200 + 2 * Math.PI * 10, 0);
    // The tape sits at the outline distance from the drawn path: sides at y = ±10,
    // caps reaching 60 mm from the centre.
    expect(Math.max(...run.points.map((point) => Math.abs(point.y)))).toBeCloseTo(10, 1);
    expect(Math.max(...run.points.map((point) => Math.abs(point.x)))).toBeCloseTo(60, 1);
  });

  it('gives a closed path two nested loops', () => {
    const runs = computeOutlineRuns(doc([ring('c', 50)]));
    expect(runs.runs).toHaveLength(2);
    const lengths = runs.runs.map((run) => run.length).sort((a, b) => a - b);
    expect(lengths[0]).toBeCloseTo(2 * Math.PI * 40, 0);
    expect(lengths[1]).toBeCloseTo(2 * Math.PI * 60, 0);
    // Both loops are continuous tape, so each gets a single wire hole.
    expect(runs.holes).toHaveLength(2);
  });

  it('merges touching outlines of the same colour into one run', () => {
    const runs = computeOutlineRuns(
      doc([
        line('a', { x: -50, y: 0 }, { x: 50, y: 0 }),
        line('b', { x: 0, y: -50 }, { x: 0, y: 50 }),
      ]),
    );
    expect(runs.runs).toHaveLength(1);
    expect(runs.runs[0].closed).toBe(true);
    expect(runs.runs[0].length).toBeCloseTo(2 * (200 + 2 * Math.PI * 10), 0);
  });

  it('interrupts a lower tape where a higher one of another colour passes', () => {
    const runs = computeOutlineRuns(
      doc([
        line('a', { x: -50, y: 0 }, { x: 50, y: 0 }),
        line('b', { x: 0, y: -50 }, { x: 0, y: 50 }, { color: '#ff0000' }),
      ]),
    );
    const top = runs.runs.filter((run) => run.pathId === 'a');
    const bottom = runs.runs.filter((run) => run.pathId === 'b');
    // The upper tape is untouched, the lower one is cut at every crossing.
    expect(top).toHaveLength(1);
    expect(top[0].closed).toBe(true);
    expect(bottom.length).toBeGreaterThanOrEqual(2);
    expect(bottom.every((run) => !run.closed)).toBe(true);
    // Both ends of each interrupted piece get a wire hole.
    expect(runs.holes.length).toBe(1 + bottom.length * 2);
    for (const run of bottom) {
      expect(run.color).toBe('#ff0000');
    }
  });

  it('keeps the tape of the path that is higher in the list', () => {
    const swapped = computeOutlineRuns(
      doc([
        line('b', { x: 0, y: -50 }, { x: 0, y: 50 }, { color: '#ff0000' }),
        line('a', { x: -50, y: 0 }, { x: 50, y: 0 }),
      ]),
    );
    const red = swapped.runs.filter((run) => run.pathId === 'b');
    const other = swapped.runs.filter((run) => run.pathId === 'a');
    expect(red).toHaveLength(1);
    expect(red[0].closed).toBe(true);
    expect(other.every((run) => !run.closed)).toBe(true);
  });

  it('does nothing while the project routes the tape along the centre', () => {
    const base = doc([line('a', { x: -50, y: 0 }, { x: 50, y: 0 })]);
    const centre: ProjectDoc = { ...base, tape: { ...base.tape, routeMode: 'center' } };
    expect(computeOutlineRuns(centre).runs).toHaveLength(0);
  });

  it('lets a single path override the project mode and its size', () => {
    const base = createDefaultProject();
    const overridden: ProjectDoc = {
      ...base,
      subpaths: [line('a', { x: -50, y: 0 }, { x: 50, y: 0 }, { routeMode: 'outline', outlineSize: 5 })],
      tape: { ...base.tape, routeMode: 'center', outlineSize: 20 },
    };
    const runs = computeOutlineRuns(overridden);
    expect(runs.runs).toHaveLength(1);
    expect(runs.runs[0].length).toBeCloseTo(200 + 2 * Math.PI * 5, 0);
    expect(runs.outlinePathIds).toEqual(['a']);
    expect(runStats(runs.runs, 'a')).toEqual({ length: runs.runs[0].length, count: 1 });
  });

  it('builds channel geometry only from the runs and the construction paths', () => {
    const runs = computeOutlineRuns(
      doc([
        line('a', { x: -50, y: 0 }, { x: 50, y: 0 }),
        line('c', { x: -80, y: 40 }, { x: 80, y: 40 }, { kind: 'construction' }),
      ]),
    );
    expect(runs.paths.some((path) => path.id === 'run:0')).toBe(true);
    expect(runs.paths.some((path) => path.id === 'c')).toBe(true);
    expect(runs.holes.every((hole) => hole.subpathId === 'a')).toBe(true);
  });

  it('feeds the builder with the runs and drops pitch checks', () => {
    const project = doc([
      line('a', { x: -50, y: 0 }, { x: 50, y: 0 }),
      line('b', { x: 0, y: -50 }, { x: 0, y: 50 }, { color: '#4fe3ff' }),
    ]);
    const request = createBuildRequest(project);
    // Channel follows the runs only; the drawn paths are gone from the payload.
    expect(request.paths.some((path) => path.id.startsWith('run:'))).toBe(true);
    expect(request.paths.some((path) => path.id === 'a' || path.id === 'b')).toBe(false);
    expect(request.paths.filter((path) => path.kind === 'strip').length).toBe(
      request.paths.filter((path) => path.id.startsWith('run:')).length,
    );
    // Every open end of an interrupted run gets a wire hole.
    expect(request.holes.length).toBe(1 + 4 * 2);

    const plan = createPlan(project, 1);
    expect(plan.baseFaces.length).toBeGreaterThan(0);
    expect(plan.holes.length).toBe(request.holes.length);
    expect(plan.checks.some((warning) => warning.code === 'notMultiple')).toBe(false);
    expect(plan.checks.some((warning) => warning.code === 'pitchNotApplicable')).toBe(true);
  });
});
