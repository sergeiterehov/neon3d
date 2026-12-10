import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '../lib/defaults';
import { computeTapeRuns, runStats } from '../geometry/runs';
import { createBuildRequest } from '../geometry/request';
import { createPlan, pathTapeStats } from '../geometry/plan';
import { areaOfFaces } from '../geometry/clipper';
import { distanceToPolyline } from '../geometry/polyline';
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

describe('centre tape runs', () => {
  const centreDoc = (subpaths: Subpath[], merge: boolean): ProjectDoc => {
    const base = createDefaultProject();
    return {
      ...base,
      subpaths,
      groups: merge
        ? [{ id: 'merged', name: 'Merged', parentId: null, mergeTape: true }]
        : [],
      tape: { ...base.tape, routeMode: 'center' },
    };
  };

  it('cuts one of two crossing paths unless they are merged into one tape', () => {
    const cross = [
      line('a', { x: -50, y: 0 }, { x: 50, y: 0 }, { color: '#ff7a1a' }),
      line('b', { x: 0, y: -50 }, { x: 0, y: 50 }, { color: '#ff7a1a', groupId: 'merged' }),
    ];
    // A plus drawn as two paths: the later one is cut into two pieces.
    const loose = computeTapeRuns(centreDoc(cross, false));
    expect(loose.runs).toHaveLength(3);
    // One merged tape crosses itself freely: both paths stay whole, nothing is cut.
    const merged = centreDoc([{ ...cross[0], groupId: 'merged' }, cross[1]], true);
    const runs = computeTapeRuns(merged);
    expect(runs.runs).toHaveLength(2);
    expect(runs.runs.map((run) => Math.round(run.length))).toEqual([100, 100]);
    // Every end is a drawn end, so each of the four gets its wire hole.
    expect(runs.holes).toHaveLength(4);
  });
});

describe('outline tape runs', () => {
  it('wraps an open path in one loop of the expected length', () => {
    const runs = computeTapeRuns(doc([line('a', { x: -50, y: 0 }, { x: 50, y: 0 })]));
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
    const runs = computeTapeRuns(doc([ring('c', 50)]));
    expect(runs.runs).toHaveLength(2);
    const lengths = runs.runs.map((run) => run.length).sort((a, b) => a - b);
    expect(lengths[0]).toBeCloseTo(2 * Math.PI * 40, 0);
    expect(lengths[1]).toBeCloseTo(2 * Math.PI * 60, 0);
    // Both loops are continuous tape, so each gets a single wire hole.
    expect(runs.holes).toHaveLength(2);
  });

  it('merges touching outlines of the same colour into one run', () => {
    const runs = computeTapeRuns(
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
    const runs = computeTapeRuns(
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

  it('drops the cap fragments of a crossed outline loop', () => {
    const runs = computeTapeRuns(
      doc([
        line('a', { x: -50, y: 0 }, { x: 50, y: 0 }),
        line('b', { x: 0, y: -50 }, { x: 0, y: 50 }, { color: '#4fe3ff' }),
      ]),
    );
    const lower = runs.runs.filter((run) => run.pathId === 'b');
    // Only the two long sides survive: the short pieces inside the upper loop are gone.
    expect(lower).toHaveLength(2);
    expect(lower.every((run) => !run.closed)).toBe(true);
    expect(runs.holes.filter((hole) => hole.subpathId === 'b')).toHaveLength(4);
  });

  it('keeps the tape of the path that is higher in the list', () => {
    const swapped = computeTapeRuns(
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

  it('keeps the plain centre line when the project routes the tape along it', () => {
    const base = doc([line('a', { x: -50, y: 0 }, { x: 50, y: 0 })]);
    const centre: ProjectDoc = { ...base, tape: { ...base.tape, routeMode: 'center' } };
    const runs = computeTapeRuns(centre);
    expect(runs.runs).toHaveLength(1);
    expect(runs.runs[0].kind).toBe('centre');
    expect(runs.runs[0].length).toBeCloseTo(100, 1);
    expect(runs.outlinePathIds).toEqual([]);
  });

  it('lets a single path override the project mode and its size', () => {
    const base = createDefaultProject();
    const overridden: ProjectDoc = {
      ...base,
      subpaths: [line('a', { x: -50, y: 0 }, { x: 50, y: 0 }, { routeMode: 'outline', outlineSize: 5 })],
      tape: { ...base.tape, routeMode: 'center', outlineSize: 20 },
    };
    const runs = computeTapeRuns(overridden);
    expect(runs.runs).toHaveLength(1);
    expect(runs.runs[0].length).toBeCloseTo(200 + 2 * Math.PI * 5, 0);
    expect(runs.outlinePathIds).toEqual(['a']);
    expect(runStats(runs.runs, 'a')).toEqual({ length: runs.runs[0].length, count: 1 });
  });

  it('builds channel geometry only from the runs and the construction paths', () => {
    const runs = computeTapeRuns(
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
    // The upper tape keeps one piece and one hole; the lower one is cut in two,
    // and every fresh end gets a wire hole — no fragment survives inside the loop.
    const upper = computeTapeRuns(project).runs.filter((run) => run.pathId === 'a');
    const lower = computeTapeRuns(project).runs.filter((run) => run.pathId === 'b');
    expect(upper).toHaveLength(1);
    expect(lower).toHaveLength(2);
    expect(request.holes.length).toBe(1 + lower.length * 2);

    const plan = createPlan(project, 1);
    expect(plan.baseFaces.length).toBeGreaterThan(0);
    expect(plan.holes.length).toBe(request.holes.length);
    expect(plan.checks.some((warning) => warning.code === 'notMultiple')).toBe(false);
    expect(plan.checks.some((warning) => warning.code === 'pitchNotApplicable')).toBe(true);
    // The panels read the same numbers from the plan, so nothing plans in the UI thread.
    for (const path of project.subpaths) {
      expect(pathTapeStats(plan, path.id)).toEqual(
        runStats(computeTapeRuns(project).runs, path.id),
      );
    }
    expect(pathTapeStats(null, 'a')).toEqual({ length: 0, count: 1 });
  });

  it('splits a centre tape crossed by another centre tape, always', () => {
    const base = createDefaultProject();
    const project: ProjectDoc = {
      ...base,
      subpaths: [
        line('a', { x: -50, y: 0 }, { x: 50, y: 0 }),
        line('b', { x: 0, y: -50 }, { x: 0, y: 50 }),
      ],
      tape: { ...base.tape, routeMode: 'center' },
    };
    const runs = computeTapeRuns(project);
    const first = runs.runs.filter((run) => run.pathIds.includes('a'));
    const second = runs.runs.filter((run) => run.pathIds.includes('b'));
    expect(first).toHaveLength(1);
    expect(first[0].closed).toBe(false);
    expect(second).toHaveLength(2);
    // Cut ends of the interrupted tape get a wire hole on each side.
    const holes = runs.holes.filter((hole) => hole.subpathId === 'b');
    expect(holes.length).toBeGreaterThanOrEqual(4);
  });

  it('cuts the centre tape where an outline tape of a higher path crosses it', () => {
    const base = createDefaultProject();
    const project: ProjectDoc = {
      ...base,
      subpaths: [
        line('outline', { x: -50, y: 0 }, { x: 50, y: 0 }, { routeMode: 'outline' }),
        line('centre', { x: 0, y: -60 }, { x: 0, y: 60 }),
      ],
      tape: { ...base.tape, routeMode: 'center', outlineSize: 10 },
    };
    const runs = computeTapeRuns(project);
    const outline = runs.runs.filter((run) => run.kind === 'outline');
    const centre = runs.runs.filter((run) => run.kind === 'centre');
    expect(outline).toHaveLength(1);
    expect(outline[0].closed).toBe(true);
    expect(centre.length).toBeGreaterThanOrEqual(2);
    expect(centre.every((run) => !run.closed)).toBe(true);
  });

  it('fills the band between the two sides of an outline tape, not the loop', () => {
    const base = createDefaultProject();
    const project: ProjectDoc = {
      ...base,
      subpaths: [ring('c', 50)],
      tape: { ...base.tape, routeMode: 'outline', outlineSize: 10 },
      base: { ...base.base, method: 'stroke', strokeWidth: 8, fillTapeContour: false },
    };
    // The fill covers the outline band of a radius-50 ring: 4π·r·size ≈ 6283 mm².
    const fill = computeTapeRuns(project).fill;
    expect(areaOfFaces(fill)).toBeGreaterThan(6000);
    expect(areaOfFaces(fill)).toBeLessThan(6600);
    // The counter of the letter stays open: the fill keeps a hole in the middle.
    expect(fill.some((face) => face.holes.length > 0)).toBe(true);

    const without = createPlan(project, 1);
    const withFill = createPlan({ ...project, base: { ...project.base, fillTapeContour: true } }, 2);
    const gained = areaOfFaces(withFill.baseFaces) - areaOfFaces(without.baseFaces);
    // A solid block would add π·(50 + 10 + tape width)² ≈ 12000 mm².
    expect(gained).toBeGreaterThan(2000);
    expect(gained).toBeLessThan(6000);
  });

  it('fills the strip between the sides of an open outline tape', () => {
    const project = doc([line('a', { x: -50, y: 0 }, { x: 50, y: 0 })]);
    const fill = computeTapeRuns(project).fill;
    // A 20 mm band around a 100 mm line with round caps: 2000 + π·10² mm².
    expect(areaOfFaces(fill)).toBeCloseTo(2000 + Math.PI * 100, -1);
  });

  it('does not fill anything for a path routed along the centre', () => {
    const base = createDefaultProject();
    const project: ProjectDoc = {
      ...base,
      subpaths: [ring('c', 50)],
      tape: { ...base.tape, routeMode: 'center' },
    };
    expect(computeTapeRuns(project).fill).toHaveLength(0);
  });

  it('leaves no tape fragment inside the loop of a higher tape', () => {
    const base = createDefaultProject();
    // A wide closed loop crossed by a lower horizontal tape: the crossing piece of
    // the lower tape must disappear instead of becoming a short isolated segment.
    const project: ProjectDoc = {
      ...base,
      subpaths: [
        ring('loop', 40, { routeMode: 'outline' }),
        line('tape', { x: -80, y: 0 }, { x: 80, y: 0 }, { routeMode: 'center', color: '#4fe3ff' }),
      ],
      tape: { ...base.tape, routeMode: 'outline', outlineSize: 8 },
    };
    const runs = computeTapeRuns(project);
    const lower = runs.runs.filter((run) => run.pathIds.includes('tape'));
    // Two outer pieces: the tape stops at the inner loop and continues after the ring.
    expect(lower).toHaveLength(2);
    for (const run of lower) {
      expect(run.points.some((point) => Math.hypot(point.x, point.y) < 30)).toBe(false);
    }
  });

  it('keeps a single tape that starts or ends inside a big loop', () => {
    const base = createDefaultProject();
    // The diagonal tape begins in the middle of the ring's inside; only its free end
    // must survive, the fragment between the ring's two sides must not.
    const project: ProjectDoc = {
      ...base,
      subpaths: [
        ring('loop', 60, { routeMode: 'outline' }),
        line('diag', { x: 0, y: 0 }, { x: 140, y: 140 }, { routeMode: 'center' }),
      ],
      tape: { ...base.tape, routeMode: 'outline', outlineSize: 8 },
    };
    const runs = computeTapeRuns(project);
    const tape = runs.runs.filter((run) => run.pathIds.includes('diag'));
    expect(tape).toHaveLength(2);
    // The piece that starts at the path start is still there, up to the ring.
    const segment = tape.find((run) => Math.hypot(run.points[0].x, run.points[0].y) < 1);
    expect(segment).toBeDefined();
    expect(segment!.length).toBeGreaterThan(20);
    // And the tape continues outside the ring.
    expect(tape.some((run) => Math.hypot(run.points[run.points.length - 1].x, run.points[run.points.length - 1].y) > 150)).toBe(true);
  });

  it('moves a hole at a cut end under its own tape, clear of the crossing one', () => {
    const base = createDefaultProject();
    const project: ProjectDoc = {
      ...base,
      subpaths: [
        line('a', { x: -60, y: 0 }, { x: 60, y: 0 }),
        line('b', { x: 0, y: -60 }, { x: 0, y: 60 }, { color: '#4fe3ff' }),
      ],
      tape: { ...base.tape, routeMode: 'center', width: 4, holeDiameter: 4 },
    };
    const runs = computeTapeRuns(project);
    const upper = runs.runs.filter((run) => run.pathIds.includes('a'));
    const lower = runs.runs.filter((run) => run.pathIds.includes('b'));
    expect(upper).toHaveLength(1);
    expect(lower).toHaveLength(2);
    const clearance = base.tape.width / 2 + base.tape.holeDiameter / 2;
    for (const hole of runs.holes) {
      for (const run of upper) {
        if (hole.subpathId === 'a') continue;
        // The hole must not reach the tape above.
        expect(distanceToPolyline(run.points, run.closed, hole)).toBeGreaterThanOrEqual(
          clearance - 1e-6,
        );
      }
    }
  });

  it('keeps the hole under its own tape when the tapes cross at a shallow angle', () => {
    const base = createDefaultProject();
    const project: ProjectDoc = {
      ...base,
      subpaths: [
        line('a', { x: -80, y: -30 }, { x: 80, y: 30 }),
        // Crosses the first tape at a shallow angle, so the plain inset is not enough.
        line('b', { x: -80, y: -10 }, { x: 80, y: 10 }, { color: '#4fe3ff' }),
      ],
      tape: { ...base.tape, routeMode: 'center', width: 4, holeDiameter: 4 },
    };
    const runs = computeTapeRuns(project);
    const upper = runs.runs.filter((run) => run.pathIds.includes('a'));
    for (const hole of runs.holes) {
      if (hole.subpathId === 'a') continue;
      for (const run of upper) {
        expect(distanceToPolyline(run.points, run.closed, hole)).toBeGreaterThanOrEqual(
          base.tape.width / 2 + base.tape.holeDiameter / 2 - 1e-6,
        );
      }
    }
  });

  it('moves the hole of a free end too when it would touch another tape', () => {
    const base = createDefaultProject();
    const project: ProjectDoc = {
      ...base,
      subpaths: [
        line('a', { x: -60, y: 0 }, { x: 60, y: 0 }),
        // A short tape whose free end sits right under the first tape.
        line('b', { x: 1.5, y: -40 }, { x: 1.5, y: -2 }, { color: '#4fe3ff' }),
      ],
      tape: { ...base.tape, routeMode: 'center', width: 4, holeDiameter: 4 },
    };
    const runs = computeTapeRuns(project);
    const upper = runs.runs.filter((run) => run.pathIds.includes('a'));
    for (const hole of runs.holes) {
      if (hole.subpathId === 'a') continue;
      for (const run of upper) {
        expect(distanceToPolyline(run.points, run.closed, hole)).toBeGreaterThanOrEqual(
          base.tape.width / 2 + base.tape.holeDiameter / 2 - 1e-6,
        );
      }
    }
  });

  it('keeps the band corners of an interrupted tape off the crossing tape', () => {
    const base = createDefaultProject();
    const width = base.tape.width;
    // The lower tape meets the upper one at a shallow angle, where a straight end cap
    // would otherwise let its corners dig into the upper band.
    const project: ProjectDoc = {
      ...base,
      subpaths: [
        line('a', { x: -120, y: -40 }, { x: 120, y: 40 }),
        line('b', { x: -120, y: -12 }, { x: 120, y: 12 }, { color: '#4fe3ff' }),
      ],
      tape: { ...base.tape, routeMode: 'center', width, holeDiameter: 4 },
    };
    const runs = computeTapeRuns(project);
    const upper = runs.runs.filter((run) => run.pathIds.includes('a'));
    const lower = runs.runs.filter((run) => run.pathIds.includes('b'));
    expect(lower.length).toBeGreaterThanOrEqual(2);
    for (const run of lower) {
      for (const [index, fromStart] of [[0, true], [run.points.length - 1, false]] as const) {
        const point = run.points[index];
        const neighbour = fromStart ? run.points[1] : run.points[run.points.length - 2];
        const length = Math.hypot(neighbour.x - point.x, neighbour.y - point.y) || 1;
        const nx = (-(neighbour.y - point.y) / length) * (width / 2);
        const ny = ((neighbour.x - point.x) / length) * (width / 2);
        for (const corner of [
          { x: point.x + nx, y: point.y + ny },
          { x: point.x - nx, y: point.y - ny },
        ]) {
          for (const blocker of upper) {
            expect(distanceToPolyline(blocker.points, blocker.closed, corner)).toBeGreaterThanOrEqual(
              width / 2 - 1e-6,
            );
          }
        }
      }
    }
  });
});
