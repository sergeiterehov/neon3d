import { describe, expect, it } from 'vitest';
import { areaOfFaces } from '../geometry/clipper';
import { buildBaseFaces, buildChannelFaces } from '../geometry/baseArea';
import { computeHoles } from '../path/strip';
import { createDefaultProject } from '../lib/defaults';
import { createBuildRequest } from '../geometry/request';
import type { Subpath } from '../types/project';

const subpath = (id: string, points: [number, number][]): Subpath => ({
  id,
  closed: false,
  seamOffset: 0,
  nodes: points.map(([x, y]) => ({ x, y })),
});

describe('construction paths', () => {
  it('do not get a channel but still shape the base', () => {
    const strip = subpath('strip', [[0, 0], [100, 0]]);
    const construction = { ...subpath('frame', [[0, 20], [100, 20]]), kind: 'construction' as const };
    const doc = {
      ...createDefaultProject(),
      subpaths: [strip, construction],
      base: { ...createDefaultProject().base, method: 'stroke' as const, strokeWidth: 30 },
    };
    const request = createBuildRequest(doc);
    expect(request.paths.find((item) => item.id === 'frame')?.kind).toBe('construction');
    const channel = buildChannelFaces(request.paths, 12);
    expect(areaOfFaces(channel)).toBeGreaterThan(0);
    const stripOnly = buildChannelFaces(
      request.paths.filter((item) => item.kind !== 'construction'),
      12,
    );
    expect(areaOfFaces(channel)).toBeCloseTo(areaOfFaces(stripOnly), 3);
    const base = buildBaseFaces(request);
    expect(areaOfFaces(base)).toBeGreaterThan(
      areaOfFaces(
        buildBaseFaces({
          ...request,
          paths: request.paths.filter((item) => item.kind !== 'construction'),
        }),
      ),
    );
  });

  it('creates no wire holes', () => {
    const construction = { ...subpath('frame', [[0, 20], [100, 20]]), kind: 'construction' as const };
    const doc = {
      ...createDefaultProject(),
      subpaths: [subpath('strip', [[0, 0], [100, 0]]), construction],
    };
    const holes = computeHoles(doc);
    expect(holes.some((hole) => hole.subpathId === 'frame')).toBe(false);
  });
});
