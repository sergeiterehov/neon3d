import { describe, expect, it } from 'vitest';
import {
  bandsFromPaths,
  findStripOverlaps,
  pointInFaces,
  trimBandsPerPath,
  trimStripBands,
} from '../geometry/strips';
import { areaOfFaces } from '../geometry/clipper';
import { buildBaseFaces, buildChannelFaces } from '../geometry/baseArea';
import { computeHoles } from '../path/strip';
import type { BuildPath } from '../geometry/types';
import { createDefaultProject } from '../lib/defaults';
import { createBuildRequest } from '../geometry/request';
import type { Subpath } from '../types/project';

const path = (id: string, points: [number, number][]): BuildPath => ({
  id,
  closed: false,
  points,
});

const horizontal = path('h', [[0, 0], [100, 0]]);
const vertical = path('v', [[50, -50], [50, 50]]);
const WIDTH = 12;

describe('strip crossings', () => {
  it('finds the overlap of two crossing strips', () => {
    const bands = bandsFromPaths([horizontal, vertical], WIDTH);
    const overlaps = findStripOverlaps(bands);
    expect(overlaps.length).toBeGreaterThan(0);
    expect(areaOfFaces(overlaps)).toBeCloseTo(WIDTH * WIDTH, 0);
  });

  it('trims the later strip and splits it into pieces', () => {
    const bands = bandsFromPaths([horizontal, vertical], WIDTH);
    const rawArea = areaOfFaces(bands[1].faces);
    const trimmed = trimBandsPerPath(bands);
    const trimmedArea = areaOfFaces(trimmed[1]);
    expect(trimmed[1].length).toBeGreaterThan(1);
    expect(trimmedArea).toBeLessThan(rawArea);
    expect(trimmedArea).toBeGreaterThan(rawArea - WIDTH * WIDTH - 1);
  });

  it('leaves non-crossing strips intact', () => {
    const parallel = path('p', [[0, 30], [100, 30]]);
    const bands = bandsFromPaths([horizontal, parallel], WIDTH);
    expect(findStripOverlaps(bands)).toHaveLength(0);
    const rawArea = areaOfFaces(bands.flatMap((band) => band.faces));
    expect(areaOfFaces(trimStripBands(bands))).toBeCloseTo(rawArea, 3);
  });

  it('trims an end that only slightly overlaps', () => {
    const a = path('a', [[0, 0], [30, 0]]);
    const b = path('b', [[20, 0], [50, 0]]);
    const bands = bandsFromPaths([a, b], WIDTH);
    const rawB = areaOfFaces(bands[1].faces);
    const trimmed = trimStripBands(bands);
    const trimmedB = areaOfFaces(trimmed.slice(bands[0].faces.length));
    expect(trimmedB).toBeLessThan(rawB);
    expect(trimmedB).toBeGreaterThan(0);
  });

  it('checks points against trimmed faces', () => {
    const bands = bandsFromPaths([horizontal, vertical], WIDTH);
    const trimmed = trimBandsPerPath(bands);
    expect(pointInFaces(trimmed[1], { x: 50, y: 0 })).toBe(false);
    expect(pointInFaces(trimmed[1], { x: 50, y: 25 })).toBe(true);
    const flat = trimmed.flat();
    expect(pointInFaces(flat, { x: 10, y: 0 })).toBe(true);
  });
});

const subpath = (id: string, points: [number, number][]): Subpath => ({
  id,
  closed: false,
  seamOffset: 0,
  nodes: points.map(([x, y]) => ({ x, y })),
});

describe('auto-split build request', () => {
  it('sends trimmed channel faces only when auto-split is on', () => {
    const base = createDefaultProject();
    const doc = {
      ...base,
      subpaths: [subpath('a', [[0, 0], [100, 0]]), subpath('b', [[50, -50], [50, 50]])],
    };
    const off = createBuildRequest({ ...doc, stripAutoSplit: false });
    expect(off.channelFaces).toBeUndefined();
    const on = createBuildRequest({ ...doc, stripAutoSplit: true });
    expect(on.channelFaces?.length).toBeGreaterThan(0);
  });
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
      request.paths.filter((item) => item.id === 'strip'),
      12,
    );
    expect(areaOfFaces(channel)).toBeCloseTo(areaOfFaces(stripOnly), 3);
    const base = buildBaseFaces(request);
    expect(areaOfFaces(base)).toBeGreaterThan(areaOfFaces(buildBaseFaces({ ...request, paths: request.paths.filter((item) => item.id === 'strip') })));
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
