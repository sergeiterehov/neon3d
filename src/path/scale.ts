import type { NodeKind, ProjectDoc, RulerLine, Subpath, Vec2 } from '../types/project';

const scalePoint = (point: Vec2, sx: number, sy: number): Vec2 => ({
  x: point.x * sx,
  y: point.y * sy,
});

/** Scale one subpath in the XY plane; per-axis so a work area may stretch. */
export function scaleSubpathPoints(subpath: Subpath, sx: number, sy: number): Subpath {
  const factor = (Math.abs(sx) + Math.abs(sy)) / 2;
  return {
    ...subpath,
    nodes: subpath.nodes.map((node) => ({
      ...node,
      x: node.x * sx,
      y: node.y * sy,
      in: node.in ? scalePoint(node.in, sx, sy) : undefined,
      out: node.out ? scalePoint(node.out, sx, sy) : undefined,
      kind: node.kind as NodeKind | undefined,
      fillet: node.fillet ? node.fillet * factor : undefined,
    })),
    arcs: subpath.arcs?.map((arc) => ({
      ...arc,
      center: scalePoint(arc.center, sx, sy),
      radius: arc.radius ? arc.radius * factor : undefined,
    })),
    cloneOffset: subpath.cloneOffset
      ? { x: subpath.cloneOffset.x * sx, y: subpath.cloneOffset.y * sy }
      : undefined,
  };
}

/**
 * Scale every point of the drawing — paths, cut lines and rulers — without
 * touching strip, base or frame parameters.
 */
export function scaleDocumentPoints(doc: ProjectDoc, sx: number, sy: number): ProjectDoc {
  if (sx === 1 && sy === 1) return doc;
  return {
    ...doc,
    subpaths: doc.subpaths.map((subpath) => scaleSubpathPoints(subpath, sx, sy)),
    rulers: doc.rulers.map(
      (ruler): RulerLine => ({
        ...ruler,
        a: scalePoint(ruler.a, sx, sy),
        b: scalePoint(ruler.b, sx, sy),
      }),
    ),
    cut: {
      ...doc.cut,
      cuts: doc.cut.cuts.map((cut) => ({
        ...cut,
        a: scalePoint(cut.a, sx, sy),
        b: scalePoint(cut.b, sx, sy),
      })),
    },
  };
}
