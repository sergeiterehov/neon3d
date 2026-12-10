import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '../lib/defaults';
import { createBuildRequest } from '../geometry/request';
import { clampIntoSeam, fitDovetail, seamFraction } from '../geometry/cuts';
import {
  autoCutLines,
  balanceRingCuts,
  boundsOfFaces,
  buildCutCells,
  extendLine,
  splitPolygon,
  trimCutToNetwork,
  createCutPlan,
  cutExtent,
  dovetailPolygon,
  seamDetour,
  type Bounds,
} from '../geometry/cuts';
import { buildCutFaces } from '../geometry/cuts';
import { areaOfFaces, intersectFaces, type FacePoly } from '../geometry/clipper';
import { pointInPolygon } from '../geometry/cuts';
import type { ProjectDoc, Subpath, Vec2 } from '../types/project';

const bounds: Bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };

describe('cut cells', () => {
  it('splits a rectangle by a vertical line', () => {
    const [left, right] = splitPolygon(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      { x: 50, y: 0 },
      { x: 50, y: 100 },
    );
    expect(left.length).toBeGreaterThanOrEqual(3);
    expect(right.length).toBeGreaterThanOrEqual(3);
    expect(left.every((point) => point.x <= 50.001)).toBe(true);
    expect(right.every((point) => point.x >= 49.999)).toBe(true);
  });

  it('builds cells for crossing cuts', () => {
    const cells = buildCutCells(bounds, [
      { a: { x: 50, y: -10 }, b: { x: 50, y: 110 } },
      { a: { x: -10, y: 40 }, b: { x: 110, y: 40 } },
    ]);
    expect(cells).toHaveLength(4);
  });

  it('extends a line to the bounds', () => {
    const line = extendLine({ x: 20, y: 20 }, { x: 80, y: 80 }, bounds);
    expect(line.a.x).toBeCloseTo(0, 3);
    expect(line.a.y).toBeCloseTo(0, 3);
    expect(line.b.x).toBeCloseTo(100, 3);
    expect(line.b.y).toBeCloseTo(100, 3);
  });

  it('trims a cut to the work area edge or the nearest other cut', () => {
    const ring: Vec2[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const trimmed = trimCutToNetwork(
      ring,
      [{ a: { x: 0, y: 45 }, b: { x: 100, y: 45 } }],
      { x: 50, y: 20 },
      { x: 50, y: 35 },
    );
    expect(trimmed.a.y).toBeCloseTo(0, 2);
    expect(trimmed.b.y).toBeCloseTo(45, 2);
    expect(trimmed.a.x).toBeCloseTo(50, 2);
    expect(trimmed.b.x).toBeCloseTo(50, 2);
  });

  it('generates a fit-to-bed grid', () => {
    const lines = autoCutLines(
      { minX: 0, minY: 0, maxX: 600, maxY: 400 },
      { bedX: 240, bedY: 240, bedZ: 240, margin: 8 },
    );
    expect(lines).toHaveLength(3);
    expect(lines.filter((line) => Math.abs(line.a.x - line.b.x) < 1e-6)).toHaveLength(2);
    expect(lines.filter((line) => Math.abs(line.a.y - line.b.y) < 1e-6)).toHaveLength(1);
  });
});

describe('cut plan', () => {
  const makeDoc = (): ProjectDoc => {
    const doc = createDefaultProject();
    return {
      ...doc,
      base: { ...doc.base, method: 'rect', followWorkArea: true },
      frame: { ...doc.frame, enabled: false },
      cut: {
        ...doc.cut,
        enabled: true,
        cuts: [
          {
            id: 'cut-1',
            a: { x: 0, y: -300 },
            b: { x: 0, y: 300 },
            joint: { ...doc.cut.joint, kind: 'plate-glue' },
            seam: { ...doc.cut.seam },
          },
        ],
      },
    };
  };

  it('places a back plate on a solid base', () => {
    const doc = makeDoc();
    const request = createBuildRequest(doc);
    expect(request.cutPlan).not.toBeNull();
    const plan = request.cutPlan;
    if (!plan) return;
    expect(plan.cells.length).toBe(2);
    expect(plan.joints.length).toBe(1);
    const joint = plan.joints[0];
    expect(joint.points).toHaveLength(4);
    expect(joint.length).toBeGreaterThanOrEqual(18);
    expect(joint.width).toBeGreaterThanOrEqual(14);
    expect(joint.center.x).toBeCloseTo(0, 1);
  });

  it('builds cut faces and bounds for auto layout', () => {
    const doc = makeDoc();
    const request = createBuildRequest(doc);
    const { baseFaces } = buildCutFaces(request, doc.frame);
    const box = boundsOfFaces(baseFaces, 0);
    expect(box).not.toBeNull();
    expect(box?.maxX).toBeCloseTo(300, 1);
    expect(box?.maxY).toBeCloseTo(200, 1);
  });

  it('manually positions the plate along the cut', () => {
    const doc = makeDoc();
    doc.cut.cuts[0].joint.position = 0.3;
    const request = createBuildRequest(doc);
    const plan = request.cutPlan;
    expect(plan).not.toBeNull();
    const joint = plan?.joints[0];
    expect(joint).toBeDefined();
    if (!joint) return;
    const cut = doc.cut.cuts[0];
    const dx = cut.b.x - cut.a.x;
    const dy = cut.b.y - cut.a.y;
    const t =
      ((joint.center.x - cut.a.x) * dx + (joint.center.y - cut.a.y) * dy) /
      (dx * dx + dy * dy);
    expect(t).toBeCloseTo(0.3, 2);
  });

  it('keeps the plate inside a narrow stroke and outside the frame', () => {
    const path: Subpath = {
      id: 'stroke',
      closed: false,
      seamOffset: 0,
      groupId: null,
      nodes: [
        { x: -100, y: 0 },
        { x: 100, y: 0 },
      ],
    };
    const base = createDefaultProject();
    const doc: ProjectDoc = {
      ...base,
      subpaths: [path],
      base: { ...base.base, method: 'stroke', strokeWidth: 30 },
      frame: { ...base.frame, enabled: true },
      cut: {
        ...base.cut,
        enabled: true,
        cuts: [
          {
            id: 'cut-1',
            a: { x: 0, y: -20 },
            b: { x: 0, y: 20 },
            joint: { ...base.cut.joint },
            seam: { ...base.cut.seam },
          },
        ],
      },
    };
    const request = createBuildRequest(doc);
    const plan = request.cutPlan;
    expect(plan).not.toBeNull();
    if (!plan) return;
    const { baseFaces, frameRing } = buildCutFaces(request, doc.frame);
    for (const joint of plan.joints) {
      const cos = Math.cos(joint.angle);
      const sin = Math.sin(joint.angle);
      const corners = [
        [-joint.length / 2, -joint.width / 2],
        [joint.length / 2, -joint.width / 2],
        [joint.length / 2, joint.width / 2],
        [-joint.length / 2, joint.width / 2],
      ].map(([u, v]) => ({
        x: joint.center.x + cos * u - sin * v,
        y: joint.center.y + sin * u + cos * v,
      }));
      const plate: FacePoly = { outer: corners, holes: [] };
      const plateArea = Math.abs(joint.length * joint.width);
      expect(Math.abs(areaOfFaces(intersectFaces([plate], baseFaces)))).toBeCloseTo(plateArea, 0);
      expect(Math.abs(areaOfFaces(intersectFaces([plate], frameRing)))).toBeLessThan(0.05);
      expect(joint.length).toBeLessThanOrEqual(64);
      expect(joint.width).toBeLessThanOrEqual(24);
    }
  });

  it('cuts the frame once at each crossing of a seam', () => {
    const doc = makeDoc();
    doc.frame = { ...doc.frame, enabled: true };
    doc.cut.cuts[0].joint.kind = 'frame-bridge';
    const request = createBuildRequest(doc);
    const plan = request.cutPlan;
    // One cut per crossing instead of a pair around a bridge segment: the frame
    // stays continuous across the seam and is split in two places only.
    expect(plan?.frameCuts).toHaveLength(2);
    expect(plan?.frameCuts.every((cut) => cut.bridge)).toBe(true);
    for (const cut of plan?.frameCuts ?? []) {
      expect(Math.hypot(cut.b.x - cut.a.x, cut.b.y - cut.a.y)).toBeCloseTo(
        doc.frame.thickness + 3,
        1,
      );
    }
    // Both cuts sit half a segment length away from the seam (x = 0).
    const offsets = (plan?.frameCuts ?? []).map((cut) => Math.abs(cut.a.x)).sort((a, b) => a - b);
    expect(offsets.every((offset) => Math.abs(offset - doc.cut.cuts[0].joint.bridgeLength / 2) < 1.5)).toBe(true);
  });

  it('places one fastening per base seam of the cut', () => {
    const doc = createDefaultProject();
    doc.frame.enabled = false;
    doc.cut.enabled = true;
    doc.cut.joint.kind = 'plate-glue';
    doc.cut.cuts = [
      {
        id: 'cut-1',
        a: { x: -200, y: 0 },
        b: { x: 200, y: 0 },
        joint: { ...doc.cut.joint, kind: 'plate-glue', position: undefined },
        seam: { ...doc.cut.seam },
      },
    ];
    const faces: FacePoly[] = [-120, 0, 120].map((offset) => ({
      outer: [
        { x: offset - 45, y: -60 },
        { x: offset + 45, y: -60 },
        { x: offset + 45, y: 60 },
        { x: offset - 45, y: 60 },
      ],
      holes: [],
    }));
    const request = createBuildRequest(doc);
    const plan = createCutPlan(doc, request, faces, []);
    expect(plan).not.toBeNull();
    const seams = plan?.joints.map((joint) => joint.seam).sort();
    expect(seams).toEqual([0, 1, 2]);
  });

  it('keeps a frame segment when only one seam asks for a bridge', () => {
    const doc = createDefaultProject();
    doc.frame.enabled = true;
    doc.cut.enabled = true;
    doc.cut.cuts = [
      {
        id: 'cut-1',
        a: { x: -200, y: 0 },
        b: { x: 200, y: 0 },
        joint: { ...doc.cut.joint, kind: 'plate-glue', position: undefined },
        joints: [
          { ...doc.cut.joint, kind: 'plate-glue', position: undefined },
          { ...doc.cut.joint, kind: 'frame-bridge', bridgeLength: 50 },
          { ...doc.cut.joint, kind: 'plate-glue', position: undefined },
        ],
        seam: { ...doc.cut.seam },
      },
    ];
    const faces: FacePoly[] = [-120, 0, 120].map((offset) => ({
      outer: [
        { x: offset - 45, y: -60 },
        { x: offset + 45, y: -60 },
        { x: offset + 45, y: 60 },
        { x: offset - 45, y: 60 },
      ],
      holes: [],
    }));
    const frameRing: FacePoly[] = [
      {
        outer: [
          { x: -300, y: -200 },
          { x: 300, y: -200 },
          { x: 300, y: 200 },
          { x: -300, y: 200 },
        ],
        holes: [
          [
            { x: -280, y: -180 },
            { x: -280, y: 180 },
            { x: 280, y: 180 },
            { x: 280, y: -180 },
          ],
        ],
      },
    ];
    const plan = createCutPlan(doc, createBuildRequest(doc), faces, frameRing);
    expect(plan?.frameBridge).toBe(true);
    expect(plan?.frameCuts.length).toBeGreaterThan(0);
    expect(plan?.frameCuts.every((cut) => cut.bridge)).toBe(true);
    // Seams 1 and 3 keep their plate, the bridged seam 2 gets none.
    expect(plan?.joints.map((joint) => joint.seam)).toEqual([0, 2]);
  });

  it('keeps overlapping frame cuts apart and even', () => {
    const doc = makeDoc();
    doc.frame = { ...doc.frame, enabled: true };
    doc.cut.joint.kind = 'frame-bridge';
    doc.cut.joint.bridgeLength = 50;
    doc.cut.cuts = [
      {
        id: 'cut-1',
        a: { x: 0, y: -300 },
        b: { x: 0, y: 300 },
        joint: { ...doc.cut.joint },
        seam: { ...doc.cut.seam },
      },
      {
        id: 'cut-2',
        a: { x: 20, y: -300 },
        b: { x: 20, y: 300 },
        joint: { ...doc.cut.joint },
        seam: { ...doc.cut.seam },
      },
    ];
    const request = createBuildRequest(doc);
    const plan = request.cutPlan;
    // Two seams close together give one cut per crossing (two per seam), never a duplicate.
    expect(plan?.frameCuts).toHaveLength(4);
    const signatures = new Set(
      (plan?.frameCuts ?? []).map((cut) => `${cut.a.x.toFixed(1)}:${cut.a.y.toFixed(1)}`),
    );
    expect(signatures.size).toBe(4);
  });

  it('picks the frame cut positions that even out the ring segments', () => {
    // Two seams on a 400 mm ring; each may be cut on either side of itself.
    expect(balanceRingCuts([], [[10, 30], [100, 180]], 400)).toEqual([10, 180]);
    // A single seam cannot be balanced, so the first candidate stays.
    expect(balanceRingCuts([], [[25, 75]], 200)).toEqual([25]);
    // Seams that are not bridged keep their exact crossing.
    expect(balanceRingCuts([0, 200], [[100, 120]], 400).sort((a, b) => a - b)).toEqual([0, 100, 200]);
  });

  it('keeps a frame piece between two bridged seams from collapsing', () => {
    const doc = makeDoc();
    doc.frame = { ...doc.frame, enabled: true };
    doc.cut.joint = { ...doc.cut.joint, kind: 'frame-bridge', bridgeLength: 50 };
    doc.cut.cuts = [
      { id: 'cut-1', a: { x: 0, y: -300 }, b: { x: 0, y: 300 }, joint: { ...doc.cut.joint }, seam: { ...doc.cut.seam } },
      { id: 'cut-2', a: { x: 20, y: -300 }, b: { x: 20, y: 300 }, joint: { ...doc.cut.joint }, seam: { ...doc.cut.seam } },
    ];
    const plan = createBuildRequest(doc).cutPlan;
    const top = (plan?.frameCuts ?? [])
      .filter((cut) => cut.a.y > 0)
      .map((cut) => cut.a.x)
      .sort((a, b) => a - b);
    expect(top).toHaveLength(2);
    // Both cuts would land 20 mm from each other if each seam kept the same side;
    // the balancer flips one of them so the piece between them is the wider option.
    expect(top[1] - top[0]).toBeGreaterThan(40);
  });

  it('opens the dovetail socket by the glue gap', () => {
    const doc = makeDoc();
    doc.cut.gap = 0;
    const tight = createBuildRequest(doc).cutPlan;
    doc.cut.gap = 0.4;
    const loose = createBuildRequest(doc).cutPlan;
    expect(tight?.dovetails.length).toBeGreaterThan(0);
    expect(loose?.dovetails.length).toBeGreaterThan(0);
    // The socket play is the cut gap itself: a zero gap leaves the lock tight.
    expect(tight?.dovetails[0].clearance).toBeCloseTo(0, 6);
    expect(loose?.dovetails[0].clearance).toBeCloseTo(0.4, 6);
    expect(loose?.dovetails[1]?.clearance ?? 0.4).toBeCloseTo(0.4, 6);
  });

  it('keeps the glue gap and the tab in the piece outlines', () => {
    const doc = makeDoc();
    doc.cut.gap = 0.2;
    const plan = createBuildRequest(doc).cutPlan;
    const cells = plan?.cells ?? [];
    expect(cells).toHaveLength(2);
    const inside = (x: number, y: number) =>
      cells.filter((cell) => pointInPolygon({ x, y }, cell.polygon)).length;
    // The tab belongs to the right piece, the left one gets the socket instead.
    expect(inside(-4, 0)).toBe(1);
    const right = cells.find((cell) => pointInPolygon({ x: 2, y: 0 }, cell.polygon));
    const left = cells.find((cell) => pointInPolygon({ x: -2, y: -25 }, cell.polygon));
    expect(right && pointInPolygon({ x: -4, y: 0 }, right.polygon)).toBe(true);
    expect(left && pointInPolygon({ x: -4, y: 0 }, left.polygon)).toBe(false);
    // 0.05 mm from the cut plane is inside the glue gap: no piece reaches it.
    expect(inside(0.05, -25)).toBe(0);
    expect(inside(-0.05, -25)).toBe(0);
    // A third of a millimetre away it is solid material again on both sides.
    expect(inside(0.3, -25)).toBe(1);
    expect(inside(-0.3, -25)).toBe(1);

    doc.cut.gap = 0;
    const tight = createBuildRequest(doc).cutPlan?.cells ?? [];
    const inTight = (x: number, y: number) =>
      tight.filter((cell) => pointInPolygon({ x, y }, cell.polygon)).length;
    expect(inTight(0.001, -25)).toBe(1);
    expect(inTight(-0.001, -25)).toBe(1);
  });

  it('keeps the tab of either direction inside a piece', () => {
    const doc = makeDoc();
    doc.cut.cuts = [1, -1].map((direction, index) => ({
      id: `cut-${index + 1}`,
      a: { x: index === 0 ? -20 : 20, y: -100 },
      b: { x: index === 0 ? -20 : 20, y: 100 },
      joint: { ...doc.cut.joint },
      seam: { ...doc.cut.seam, direction: direction as 1 | -1 },
    }));
    const plan = createBuildRequest(doc).cutPlan;
    expect(plan?.dovetails).toHaveLength(2);
    const cells = plan?.cells ?? [];
    for (const tab of plan?.dovetails ?? []) {
      const centre = {
        x: tab.polygon.reduce((sum, point) => sum + point.x, 0) / tab.polygon.length,
        y: tab.polygon.reduce((sum, point) => sum + point.y, 0) / tab.polygon.length,
      };
      // A tab that winds the wrong way used to be cut out of both pieces as a hole.
      expect(cells.filter((cell) => pointInPolygon(centre, cell.polygon))).toHaveLength(1);
    }
  });

  it('carries the glue gap into the cut plan', () => {
    const doc = makeDoc();
    doc.cut.gap = 0.35;
    expect(createBuildRequest(doc).cutPlan?.gap).toBeCloseTo(0.35, 6);
    const def = createDefaultProject();
    expect(def.cut.gap).toBeCloseTo(0.2, 6);
    expect(def.cut.seam.kind).toBe('dovetail');
  });

  it('does not create a cut plan when cutting is disabled', () => {
    const doc = createDefaultProject();
    const request = createBuildRequest(doc);
    expect(request.cutPlan).toBeUndefined();
  });
});

describe('dovetail seam', () => {
  const makeDoc = (): ProjectDoc => {
    const doc = createDefaultProject();
    return {
      ...doc,
      base: { ...doc.base, method: 'rect', followWorkArea: true },
      frame: { ...doc.frame, enabled: false },
      cut: {
        ...doc.cut,
        enabled: true,
        cuts: [
          {
            id: 'cut-1',
            a: { x: 0, y: -300 },
            b: { x: 0, y: 300 },
            joint: { ...doc.cut.joint },
            seam: { ...doc.cut.seam, kind: 'dovetail' },
          },
        ],
      },
    };
  };

  it('builds a trapezoid tab with a narrower neck', () => {
    const polygon = dovetailPolygon(
      { a: { x: 0, y: -50 }, b: { x: 0, y: 50 } },
      { kind: 'dovetail', position: 0.5, width: 24, depth: 8, angle: 12, direction: 1 },
    );
    expect(polygon).not.toBeNull();
    if (!polygon) return;
    const xs = polygon.map((point) => point.x);
    const ys = polygon.map((point) => point.y);
    expect(Math.max(...xs)).toBeCloseTo(0, 3);
    expect(Math.min(...xs)).toBeCloseTo(-8, 3);
    expect(Math.max(...ys)).toBeCloseTo(12, 3);
    const neck = 12 - 8 * Math.tan((12 * Math.PI) / 180);
    const neckPoints = polygon.filter((point) => Math.abs(point.x) < 1e-6).map((point) => point.y);
    expect(neckPoints.sort((a, b) => a - b)).toEqual([
      expect.closeTo(-neck, 2),
      expect.closeTo(neck, 2),
    ]);
  });

  it('walks the seam around the whole tab outline', () => {
    const seam = { kind: 'dovetail' as const, position: 0.5, width: 24, depth: 8, angle: 12, direction: 1 as const };
    const polygon = dovetailPolygon({ a: { x: 0, y: -50 }, b: { x: 0, y: 50 } }, seam);
    expect(polygon).not.toBeNull();
    if (!polygon) return;
    const detour = seamDetour(polygon);
    // Root corner, two tip corners, other root corner: the far side runs in reverse.
    expect(detour).toHaveLength(4);
    expect(detour[0]).toEqual(polygon[0]);
    expect(detour[1]).toEqual(polygon[3]);
    expect(detour[2]).toEqual(polygon[2]);
    expect(detour[3]).toEqual(polygon[1]);
  });

  it('places the tab on a solid base', () => {
    const doc = makeDoc();
    const solid = createBuildRequest(doc).cutPlan;
    expect(solid?.dovetails).toHaveLength(1);
    expect(solid?.dovetails[0].center.y).toBeCloseTo(0, 1);
    expect(solid?.dovetails[0].position).toBeCloseTo(0.5, 3);
  });

  it('shifts the tab to the nearest spot that fits', () => {
    const doc = makeDoc();
    // The position is a fraction of the seam, so 0.99 is right at its edge.
    doc.cut.cuts[0].seam.position = 0.99;
    const plan = createBuildRequest(doc).cutPlan;
    expect(plan?.dovetails).toHaveLength(1);
    const placement = plan?.dovetails[0];
    if (!placement) return;
    expect(placement.requested).toBeCloseTo(0.99, 2);
    expect(placement.position).toBeLessThan(0.99);
    expect(placement.position).toBeGreaterThan(0.3);
  });

  it('configures every plate seam on its own', () => {
    const doc = createDefaultProject();
    doc.frame.enabled = false;
    doc.cut.enabled = true;
    doc.cut.cuts = [
      {
        id: 'cut-1',
        a: { x: -200, y: 0 },
        b: { x: 200, y: 0 },
        joint: { ...doc.cut.joint, kind: 'plate-glue', position: undefined },
        seam: { ...doc.cut.seam, kind: 'dovetail', width: 24, depth: 8, position: 0.5 },
        seams: [
          { ...doc.cut.seam, kind: 'butt' },
          { ...doc.cut.seam, kind: 'dovetail', width: 40, depth: 12, position: 0.5 },
        ],
      },
    ];
    const faces: FacePoly[] = [-120, 0, 120].map((offset) => ({
      outer: [
        { x: offset - 45, y: -60 },
        { x: offset + 45, y: -60 },
        { x: offset + 45, y: 60 },
        { x: offset - 45, y: 60 },
      ],
      holes: [],
    }));
    const request = createBuildRequest(doc);
    const plan = createCutPlan(doc, request, faces, []);
    // Seam 1 is switched to a butt joint, so only seams 2 and 3 get a tab.
    expect(plan?.dovetails.map((item) => item.seam)).toEqual([1, 2]);
    const widthAlongCut = (polygon: { x: number; y: number }[]) => {
      const xs = polygon.map((point) => point.x);
      return Math.max(...xs) - Math.min(...xs);
    };
    const bySeam = new Map((plan?.dovetails ?? []).map((item) => [item.seam, item]));
    expect(widthAlongCut(bySeam.get(1)?.polygon ?? [])).toBeCloseTo(40, 1);
    expect(widthAlongCut(bySeam.get(2)?.polygon ?? [])).toBeCloseTo(24, 1);
  });

  it('drops the tab when the cut is outside the material', () => {
    const doc = makeDoc();
    doc.cut.cuts[0].a = { x: 900, y: -300 };
    doc.cut.cuts[0].b = { x: 900, y: 300 };
    const plan = createBuildRequest(doc).cutPlan;
    expect(plan?.dovetails).toHaveLength(0);
  });
});

describe('seam list and seam-relative dovetails', () => {
  const runs: FacePoly[] = [-120, 0, 120].map((offset) => ({
    outer: [
      { x: offset - 45, y: -60 },
      { x: offset + 45, y: -60 },
      { x: offset + 45, y: 60 },
      { x: offset - 45, y: 60 },
    ],
    holes: [],
  }));
  const makeDoc = (seam: Partial<ProjectDoc['cut']['seam']>): ProjectDoc => {
    const doc = createDefaultProject();
    doc.frame.enabled = false;
    doc.cut.enabled = true;
    doc.cut.cuts = [
      {
        id: 'cut-1',
        a: { x: -200, y: 0 },
        b: { x: 200, y: 0 },
        joint: { ...doc.cut.joint, kind: 'plate-glue', position: undefined },
        seam: { ...doc.cut.seam, kind: 'dovetail', ...seam },
      },
    ];
    return doc;
  };
  const build = (doc: ProjectDoc) =>
    createCutPlan(doc, createBuildRequest(doc), runs, []);

  it('lists every seam, placed or not', () => {
    const plan = build(makeDoc({ width: 24, depth: 8 }));
    expect(plan?.seams).toHaveLength(3);
    expect(plan?.seams.map((seam) => seam.index)).toEqual([0, 1, 2]);
    expect(plan?.seams.every((seam) => seam.hasTab)).toBe(true);
    // A run is 90 mm wide here, from -165 to -75 and so on.
    expect(plan?.seams[0].length).toBeCloseTo(90, 0);
    expect(plan?.seams[1].start).toBeLessThan(plan?.seams[1].end ?? 0);

    // Material too thin for any lock still gets a seam point.
    const thin: FacePoly[] = runs.map((face) => ({
      outer: face.outer.map((point) => ({ x: point.x, y: point.y * 0.02 })),
      holes: [],
    }));
    const none = createCutPlan(makeDoc({ width: 24, depth: 8 }), createBuildRequest(makeDoc({})), thin, []);
    expect(none?.seams).toHaveLength(3);
    expect(none?.seams.every((seam) => !seam.hasTab)).toBe(true);
  });

  it('keeps the default position in the middle of its own seam', () => {
    const plan = build(makeDoc({ position: 0.5 }));
    const tab = plan?.dovetails.find((item) => item.seam === 1);
    expect(tab?.center.x).toBeCloseTo(0, 0);
    expect(tab?.position).toBeCloseTo(0.5, 1);
  });

  it('never moves a tab into a neighbouring seam', () => {
    const plan = build(makeDoc({ position: 0.99 }));
    const tab = plan?.dovetails.find((item) => item.seam === 1);
    // Run 1 spans x -45..45, so the tab stays inside it.
    expect(tab?.center.x).toBeLessThan(45);
    expect(tab?.center.x).toBeGreaterThan(-45);
    expect(tab?.position).toBeLessThanOrEqual(1);
    expect(tab?.position).toBeGreaterThan(0.5);
  });

  it('places a tab on a seam outside the drawn cut', () => {
    // The cut is extended to the model bounds, so most of its seams lie well
    // beyond the segment the user drew; they still need locks.
    const wide: FacePoly[] = [
      {
        outer: [
          { x: -600, y: -60 },
          { x: 600, y: -60 },
          { x: 600, y: 60 },
          { x: -600, y: 60 },
        ],
        holes: [],
      },
    ];
    const doc = makeDoc({ position: 0.5 });
    doc.cut.cuts[0].a = { x: 200, y: 0 };
    doc.cut.cuts[0].b = { x: 300, y: 0 };
    const plan = createCutPlan(doc, createBuildRequest(doc), wide, []);
    expect(plan?.seams).toHaveLength(1);
    expect(plan?.dovetails).toHaveLength(1);
    // The tab sits at the middle of the run (x ≈ 0), well outside the drawn
    // segment 200…300: it used to be rejected there.
    expect(plan?.dovetails[0].center.x ?? 0).toBeLessThan(100);
    expect(plan?.dovetails[0].position).toBeCloseTo(0.5, 1);
    expect(plan?.seams[0].hasTab).toBe(true);
  });

  it('goes down to a tiny tab in a very narrow seam', () => {
    // A 20 mm band with the frame ring eating 3 mm at both ends leaves 14 mm
    // along the cut: the 24 mm tab has to shrink.
    const band: FacePoly[] = [
      {
        outer: [
          { x: -100, y: -10 },
          { x: 100, y: -10 },
          { x: 100, y: 10 },
          { x: -100, y: 10 },
        ],
        holes: [],
      },
    ];
    const strip = (y0: number, y1: number): FacePoly => ({
      outer: [
        { x: -100, y: y0 },
        { x: 100, y: y0 },
        { x: 100, y: y1 },
        { x: -100, y: y1 },
      ],
      holes: [],
    });
    const doc = makeDoc({ width: 24, depth: 8 });
    doc.cut.cuts[0].a = { x: 0, y: -100 };
    doc.cut.cuts[0].b = { x: 0, y: 100 };
    const plan = createCutPlan(doc, createBuildRequest(doc), band, [strip(7, 10), strip(-10, -7)]);
    expect(plan?.dovetails).toHaveLength(1);
    expect(plan?.dovetails[0].settings.width).toBeLessThanOrEqual(12);
  });

  it('shrinks the tab when the requested one does not fit', () => {
    const narrow: FacePoly[] = [
      {
        outer: [
          { x: -50, y: -7 },
          { x: 50, y: -7 },
          { x: 50, y: 7 },
          { x: -50, y: 7 },
        ],
        holes: [],
      },
    ];
    const doc = makeDoc({ width: 24, depth: 8 });
    doc.cut.cuts[0].a = { x: 0, y: -100 };
    doc.cut.cuts[0].b = { x: 0, y: 100 };
    const plan = createCutPlan(doc, createBuildRequest(doc), narrow, []);
    expect(plan?.dovetails).toHaveLength(1);
    const tab = plan?.dovetails[0];
    expect(tab?.settings.width).toBeLessThan(24);
    expect(tab?.settings.depth).toBeLessThanOrEqual(8);
    expect(plan?.seams[0].hasTab).toBe(true);
  });

  it('finds a fitting tab instead of giving up', () => {
    const narrow: FacePoly[] = [
      {
        outer: [
          { x: -50, y: -7 },
          { x: 50, y: -7 },
          { x: 50, y: 7 },
          { x: -50, y: 7 },
        ],
        holes: [],
      },
    ];
    const doc = makeDoc({ width: 24, depth: 8 });
    doc.cut.cuts[0].a = { x: 0, y: -100 };
    doc.cut.cuts[0].b = { x: 0, y: 100 };
    const request = createBuildRequest(doc);
    const tight = createCutPlan(doc, request, narrow, []);
    // The planner shrinks the tab by itself instead of leaving the seam empty.
    expect(tight?.dovetails).toHaveLength(1);
    expect(tight?.dovetails[0].settings.depth).toBeLessThan(8);
    const fit = fitDovetail({
      cut: doc.cut.cuts[0],
      others: doc.cut.cuts.filter((_, index) => index !== 0),
      seam: 0,
      baseFaces: narrow,
      channelFaces: [],
      frameRing: [],
      holes: [],
      holeRadius: 2,
      bounds: { minX: -60, minY: -17, maxX: 60, maxY: 17 },
    });
    expect(fit).not.toBeNull();
    if (!fit) return;
    expect(fit.width).toBeLessThanOrEqual(12);
    doc.cut.cuts[0].seam = { ...doc.cut.cuts[0].seam, ...fit };
    expect(createCutPlan(doc, request, narrow, [])?.dovetails).toHaveLength(1);
  });
});

describe('seam handle mapping', () => {
  // Seams are measured in fractions of the drawn cut, so a seam can sit outside 0..1
  // when the cut is extended past the drawn segment.
  const range: [number, number] = [-1.36, -1.11];

  it('maps a pointer fraction inside the seam to 0..1', () => {
    expect(seamFraction(range, -1.36)).toBeCloseTo(0, 6);
    expect(seamFraction(range, -1.235)).toBeCloseTo(0.5, 6);
    expect(seamFraction(range, -1.11)).toBeCloseTo(1, 6);
  });

  it('keeps the handle inside a seam that lies outside the drawn cut', () => {
    expect(clampIntoSeam(range, -1.235)).toBeCloseTo(-1.235, 6);
    // A pointer anywhere on the drawn cut (0..1) used to clamp to position 1.
    for (const t of [0, 0.5, 0.98]) {
      expect(clampIntoSeam(range, t)).toBeLessThan(-1.11);
      expect(clampIntoSeam(range, t)).toBeGreaterThan(-1.36);
    }
    expect(seamFraction(range, clampIntoSeam(range, 0.5))).toBeLessThan(1);
  });
});

describe('cut extents', () => {
  const plate: FacePoly[] = [
    {
      outer: [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
        { x: 300, y: 100 },
        { x: 0, y: 100 },
      ],
      holes: [],
    },
  ];
  const makeDoc = (lines: { a: Vec2; b: Vec2 }[]): ProjectDoc => {
    const doc = createDefaultProject();
    doc.frame.enabled = false;
    doc.cut.enabled = true;
    doc.cut.cuts = lines.map((line, index) => ({
      id: `cut-${index + 1}`,
      a: line.a,
      b: line.b,
      joint: { ...doc.cut.joint },
      seam: { ...doc.cut.seam },
    }));
    return doc;
  };
  const vertical = { a: { x: 150, y: -10 }, b: { x: 150, y: 110 } };
  const fromVertical = { a: { x: 150, y: 50 }, b: { x: 310, y: 50 } };
  const across = { a: { x: -10, y: 50 }, b: { x: 310, y: 50 } };
  const build = (doc: ProjectDoc) => createCutPlan(doc, createBuildRequest(doc), plate, []);
  const seamsOfCut = (plan: ReturnType<typeof build>, id: string) =>
    plan?.seams.filter((seam) => seam.cutId === id) ?? [];

  it('stops a cut where another cut is met instead of running on', () => {
    const bounds = boundsOfFaces(plate, 10)!;
    const extent = cutExtent(fromVertical, [vertical], bounds);
    expect(extent.a.x).toBeCloseTo(150, 3);
    expect(extent.b.x).toBeCloseTo(310, 3);
    // Going the other way the cut keeps running: nothing stops it there.
    const backwards = cutExtent({ a: { x: 310, y: 50 }, b: { x: 150, y: 50 } }, [vertical], bounds);
    expect(backwards.a.x).toBeCloseTo(310, 3);
    expect(backwards.b.x).toBeCloseTo(150, 3);
  });

  it('does not split the pieces behind the end of a cut', () => {
    const plan = build(makeDoc([vertical, fromVertical]));
    // Left of the vertical cut stays one piece, right of it is split in two.
    expect(plan?.cells).toHaveLength(3);
    expect(plan?.cells.some((cell) => cell.polygon.every((point) => point.x <= 150.001))).toBe(true);
  });

  it('separates the same pieces whatever order the cuts were made in', () => {
    const plan = build(makeDoc([fromVertical, vertical]));
    expect(plan?.cells).toHaveLength(3);
    expect(plan?.cells.some((cell) => cell.polygon.every((point) => point.x <= 150.001))).toBe(true);
  });

  it('gives a cut as many seams as it has joints', () => {
    const plan = build(makeDoc([vertical, fromVertical]));
    expect(seamsOfCut(plan, 'cut-2')).toHaveLength(1);
    // The vertical cut is crossed in its middle, so it has a seam on either side.
    expect(seamsOfCut(plan, 'cut-1')).toHaveLength(2);
  });

  it('splits a seam where another cut only reaches it', () => {
    // A cut that stops half a millimetre short still ends the seam there.
    const doc = makeDoc([vertical, { a: { x: 150.5, y: 50 }, b: { x: 310, y: 50 } }]);
    const plan = build(doc);
    expect(seamsOfCut(plan, 'cut-1')).toHaveLength(2);
  });

  it('keeps cuts inside the work area', () => {
    const doc = makeDoc([{ a: { x: 150, y: -400 }, b: { x: 150, y: 400 } }]);
    doc.workArea = { ...doc.workArea, width: 300, height: 100, lockAspect: false, gridStep: 1, scaleModel: false };
    const plan = build(doc);
    const extent = plan?.extents[0];
    expect(extent?.a.y).toBeCloseTo(-50, 6);
    expect(extent?.b.y).toBeCloseTo(50, 6);
  });

  it('splits a seam where another cut crosses it', () => {
    const plan = build(makeDoc([vertical, across]));
    const doc = makeDoc([vertical, across]);
    const cut = doc.cut.cuts[1];
    const seams = seamsOfCut(plan, 'cut-2');
    expect(seams).toHaveLength(2);
    const at = (fraction: number) => cut.a.x + (cut.b.x - cut.a.x) * fraction;
    expect(at(seams[0].end)).toBeCloseTo(150, 1);
    expect(at(seams[1].start)).toBeCloseTo(150, 1);
  });

  it('keeps fastenings away from another cut that passes close by', () => {
    const doc = makeDoc([vertical, across]);
    doc.cut.cuts.forEach((cut) => {
      cut.seam = { ...cut.seam, kind: 'dovetail' };
    });
    const plan = build(doc);
    const tabs = plan?.dovetails.filter((tab) => tab.cutId === 'cut-1') ?? [];
    expect(tabs.length).toBeGreaterThan(0);
    for (const tab of tabs) {
      // The vertical cut is crossed by the horizontal one: no tab may reach it.
      expect(tab.polygon.every((point) => point.y < 49 || point.y > 51)).toBe(true);
    }
  });
});

describe('sliver pieces', () => {
  const plate: FacePoly[] = [
    {
      outer: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 60 },
        { x: 0, y: 60 },
      ],
      holes: [],
    },
  ];
  const widePlate: FacePoly[] = [
    {
      outer: [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 60 },
        { x: 0, y: 60 },
      ],
      holes: [],
    },
  ];
  const makeDoc = (minPiece: number, lines: { a: Vec2; b: Vec2 }[]): ProjectDoc => {
    const doc = createDefaultProject();
    doc.frame.enabled = false;
    doc.cut.enabled = true;
    doc.cut.minPiece = minPiece;
    doc.cut.cuts = lines.map((line, index) => ({
      id: `cut-${index + 1}`,
      a: line.a,
      b: line.b,
      joint: { ...doc.cut.joint, kind: 'plate-glue', position: undefined },
      seam: { ...doc.cut.seam },
    }));
    return doc;
  };
  const horizontal = (y: number) => ({ a: { x: -400, y }, b: { x: 400, y } });
  const vertical = (x: number) => ({ a: { x, y: -400 }, b: { x, y: 400 } });
  const build = (doc: ProjectDoc, faces = plate) =>
    createCutPlan(doc, createBuildRequest(doc), faces, []);

  it('merges a 2 mm sliver into its neighbour', () => {
    expect(build(makeDoc(6, [horizontal(58)]))?.cells).toHaveLength(1);
    expect(build(makeDoc(0, [horizontal(58)]))?.cells).toHaveLength(2);
  });

  it('keeps pieces that are wide enough', () => {
    const result = build(makeDoc(6, [horizontal(30)]));
    expect(result?.cells).toHaveLength(2);
    expect(result?.joints).toHaveLength(1);
  });

  it('drops the fastening of a seam the merge removed', () => {
    const result = build(makeDoc(6, [vertical(100), vertical(104)]), widePlate);
    expect(result?.cells).toHaveLength(2);
    // The 4 mm strip is merged with the right piece, so only the outer cut
    // still separates two pieces and keeps its plate.
    expect(result?.joints).toHaveLength(1);
    expect(result?.inactiveCuts).toEqual(['cut-2']);
  });
});

describe('frame bridge joint', () => {
  const makeDoc = (): ProjectDoc => {
    const doc = createDefaultProject();
    return {
      ...doc,
      base: { ...doc.base, method: 'rect', followWorkArea: true },
      frame: { ...doc.frame, enabled: true },
      cut: {
        ...doc.cut,
        enabled: true,
        cuts: [
          {
            id: 'cut-1',
            a: { x: 0, y: -300 },
            b: { x: 0, y: 300 },
            joint: { ...doc.cut.joint, kind: 'frame-bridge', bridgeLength: 50 },
            seam: { ...doc.cut.seam },
          },
        ],
      },
    };
  };

  it('cuts the frame away from the seam and skips the back plate', () => {
    const doc = makeDoc();
    const request = createBuildRequest(doc);
    const plan = request.cutPlan;
    expect(plan).not.toBeNull();
    if (!plan) return;
    expect(plan.frameBridge).toBe(true);
    expect(plan.joints).toHaveLength(0);
    expect(plan.frameCuts).toHaveLength(2);
    for (const segment of plan.frameCuts) {
      expect(segment.bridge).toBe(true);
      const length = Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
      expect(length).toBeGreaterThan(doc.frame.thickness);
      expect(length).toBeLessThan(doc.frame.thickness + 4);
    }
  });

  it('does not offset frame cuts of a regular plate joint', () => {
    const doc = makeDoc();
    doc.cut.cuts[0].joint.kind = 'plate-glue';
    const plan = createBuildRequest(doc).cutPlan;
    expect(plan?.frameBridge).toBe(false);
    expect(plan?.frameCuts).toHaveLength(0);
  });
});
