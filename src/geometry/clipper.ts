import ClipperLib from 'clipper-lib';

export interface Pt {
  x: number;
  y: number;
}

export type Ring = Pt[];

export interface FacePoly {
  outer: Ring;
  holes: Ring[];
}

const SCALE = 1000;
const ARC_TOLERANCE = 0.04 * SCALE;

function toPath(ring: Ring): ClipperLib.Path {
  return ring.map((p) => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
}

function toPaths(rings: Ring[], minPoints = 3): ClipperLib.Paths {
  return rings.filter((ring) => ring.length >= minPoints).map(toPath);
}

function fromPath(path: ClipperLib.Path): Ring {
  const ring = path.map((p) => ({ x: p.X / SCALE, y: p.Y / SCALE }));
  if (ring.length > 1) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (Math.abs(first.x - last.x) < 1e-6 && Math.abs(first.y - last.y) < 1e-6) {
      ring.pop();
    }
  }
  return ring;
}

function treeToFaces(tree: ClipperLib.PolyTree): FacePoly[] {
  const faces: FacePoly[] = [];
  const visit = (node: ClipperLib.PolyNode) => {
    for (const child of node.Childs()) {
      if (!child.IsHole()) {
        const outer = fromPath(child.Contour());
        const holes = child
          .Childs()
          .filter((c) => c.IsHole())
          .map((c) => fromPath(c.Contour()))
          .filter((hole) => hole.length >= 3);
        if (outer.length >= 3) faces.push({ outer, holes });
      }
      visit(child);
    }
  };
  visit(tree);
  return faces;
}

export function facesToRings(faces: FacePoly[]): Ring[] {
  const rings: Ring[] = [];
  for (const face of faces) {
    rings.push(face.outer);
    rings.push(...face.holes);
  }
  return rings;
}

export function ringArea(ring: Ring): number {
  let area = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

export function areaOfFaces(faces: FacePoly[]): number {
  let area = 0;
  for (const face of faces) {
    area += Math.abs(ringArea(face.outer));
    for (const hole of face.holes) area -= Math.abs(ringArea(hole));
  }
  return Math.max(0, area);
}

function run(
  subject: Ring[],
  clip: Ring[],
  clipType: ClipperLib.ClipType,
): FacePoly[] {
  if (subject.length === 0) return [];
  const c = new ClipperLib.Clipper();
  c.PreserveCollinear = false;
  c.AddPaths(toPaths(subject), ClipperLib.PolyType.ptSubject, true);
  if (clip.length > 0) {
    c.AddPaths(toPaths(clip), ClipperLib.PolyType.ptClip, true);
  }
  const tree = new ClipperLib.PolyTree();
  c.Execute(
    clipType,
    tree,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero,
  );
  return treeToFaces(tree);
}

/** Force the same winding on every ring so NonZero unions add instead of cancel. */
export function orientRings(rings: Ring[], clockwise = false): Ring[] {
  return rings.map((ring) => {
    const path = toPath(ring);
    if (ClipperLib.Clipper.Orientation(path) !== clockwise) path.reverse();
    return fromPath(path);
  });
}

export function unionRings(rings: Ring[]): FacePoly[] {
  return run(rings, [], ClipperLib.ClipType.ctUnion);
}

export function differenceRings(subject: Ring[], clip: Ring[]): FacePoly[] {
  return run(subject, clip, ClipperLib.ClipType.ctDifference);
}

export function intersectRings(subject: Ring[], clip: Ring[]): FacePoly[] {
  return run(subject, clip, ClipperLib.ClipType.ctIntersection);
}

export function offsetRings(
  rings: Ring[],
  delta: number,
  options: {
    join?: 'round' | 'miter' | 'square';
    end?: 'closedPolygon' | 'closedLine' | 'openRound' | 'openButt' | 'openSquare';
  } = {},
): FacePoly[] {
  if (rings.length === 0 || Math.abs(delta) < 1e-9) {
    return unionRings(rings);
  }
  const join =
    options.join === 'miter'
      ? ClipperLib.JoinType.jtMiter
      : options.join === 'square'
        ? ClipperLib.JoinType.jtSquare
        : ClipperLib.JoinType.jtRound;
  const end =
    options.end === 'closedLine'
      ? ClipperLib.EndType.etClosedLine
      : options.end === 'openRound'
        ? ClipperLib.EndType.etOpenRound
        : options.end === 'openButt'
          ? ClipperLib.EndType.etOpenButt
          : options.end === 'openSquare'
            ? ClipperLib.EndType.etOpenSquare
            : ClipperLib.EndType.etClosedPolygon;
  const offset = new ClipperLib.ClipperOffset(2, ARC_TOLERANCE);
  offset.AddPaths(toPaths(rings, 2), join, end);
  const tree = new ClipperLib.PolyTree();
  offset.Execute(tree, delta * SCALE);
  return treeToFaces(tree);
}

/** Band around an open or closed path. Width is the full band width. */
export function strokePath(
  path: Ring,
  width: number,
  closed: boolean,
  cap: 'round' | 'butt' | 'square' = 'round',
): FacePoly[] {
  if (path.length < 2 || width <= 0) return [];
  const end = closed
    ? 'closedLine'
    : cap === 'butt'
      ? 'openButt'
      : cap === 'square'
        ? 'openSquare'
        : 'openRound';
  return offsetRings([path], width / 2, { join: 'round', end });
}

export function insetFaces(faces: FacePoly[], distance: number): FacePoly[] {
  if (distance <= 1e-9 || faces.length === 0) return faces;
  const results: FacePoly[] = [];
  for (const face of faces) {
    const outer = offsetRings([face.outer], -distance, {
      join: 'round',
      end: 'closedPolygon',
    });
    if (outer.length === 0) continue;
    const holes =
      face.holes.length > 0
        ? offsetRings(face.holes, distance, { join: 'round', end: 'closedPolygon' })
        : [];
    const clipped = differenceRings(facesToRings(outer), facesToRings(holes));
    results.push(...clipped);
  }
  return unionRings(facesToRings(results));
}

export function outsetFaces(faces: FacePoly[], distance: number): FacePoly[] {
  if (distance <= 1e-9 || faces.length === 0) return faces;
  const results: FacePoly[] = [];
  for (const face of faces) {
    const outer = offsetRings([face.outer], distance, {
      join: 'round',
      end: 'closedPolygon',
    });
    if (outer.length === 0) continue;
    const holes =
      face.holes.length > 0
        ? offsetRings(face.holes, -distance, { join: 'round', end: 'closedPolygon' })
        : [];
    results.push(...differenceRings(facesToRings(outer), facesToRings(holes)));
  }
  return unionRings(facesToRings(results));
}

export function intersectFaces(subject: FacePoly[], clip: FacePoly[]): FacePoly[] {
  return intersectRings(facesToRings(subject), facesToRings(clip));
}

export function differenceFaces(subject: FacePoly[], clip: FacePoly[]): FacePoly[] {
  return differenceRings(facesToRings(subject), facesToRings(clip));
}

export function roundedRectRing(
  width: number,
  height: number,
  radius: number,
  cx = 0,
  cy = 0,
): Ring {
  const w = width / 2;
  const h = height / 2;
  const r = Math.max(0, Math.min(radius, w, h));
  if (r < 1e-6) {
    return [
      { x: cx - w, y: cy - h },
      { x: cx + w, y: cy - h },
      { x: cx + w, y: cy + h },
      { x: cx - w, y: cy + h },
    ];
  }
  const steps = Math.max(4, Math.ceil(24 * (r / 20)));
  const ring: Ring = [];
  const corners = [
    { x: cx + w - r, y: cy - h + r, start: -Math.PI / 2 },
    { x: cx + w - r, y: cy + h - r, start: 0 },
    { x: cx - w + r, y: cy + h - r, start: Math.PI / 2 },
    { x: cx - w + r, y: cy - h + r, start: Math.PI },
  ];
  for (const corner of corners) {
    for (let i = 0; i <= steps; i += 1) {
      const angle = corner.start + (i / steps) * (Math.PI / 2);
      ring.push({ x: corner.x + Math.cos(angle) * r, y: corner.y + Math.sin(angle) * r });
    }
  }
  return ring;
}

export function ringPerimeter(ring: Ring): number {
  let total = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

export function ringPointAt(ring: Ring, distance: number): { point: Pt; tangent: Pt; inward: Pt } {
  const perimeter = ringPerimeter(ring);
  let remaining = ((distance % perimeter) + perimeter) % perimeter;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) continue;
    if (remaining <= len) {
      const t = remaining / len;
      const tx = (b.x - a.x) / len;
      const ty = (b.y - a.y) / len;
      const orientation = ringArea(ring) >= 0 ? 1 : -1;
      return {
        point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        tangent: { x: tx, y: ty },
        inward: { x: -ty * orientation, y: tx * orientation },
      };
    }
    remaining -= len;
  }
  const p = ring[0] ?? { x: 0, y: 0 };
  return { point: p, tangent: { x: 1, y: 0 }, inward: { x: 0, y: 1 } };
}
