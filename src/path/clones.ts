import type { PathNode, ProjectDoc, Subpath, Vec2 } from '../types/project';
import { makeId } from '../lib/id';

/**
 * Default label of a path. Clones are named after their source and their number
 * among its clones, so renaming the source renames them too.
 * `defaultName` is the translated "Path" word.
 */
export function pathLabel(
  subpaths: Subpath[],
  subpath: Subpath,
  defaultName: string,
): string {
  if (subpath.name) return subpath.name;
  const index = subpaths.findIndex((item) => item.id === subpath.id);
  const own = `${defaultName} ${index + 1}`;
  if (!subpath.cloneOf) return own;
  const rootId = rootSourceId(subpaths, subpath.id) ?? subpath.cloneOf;
  const root = subpaths.find((item) => item.id === rootId);
  if (!root) return own;
  const rootIndex = subpaths.findIndex((item) => item.id === root.id);
  const base = root.name || `${defaultName} ${rootIndex + 1}`;
  const clones = subpaths.filter(
    (item) => item.cloneOf && (rootSourceId(subpaths, item.id) ?? item.cloneOf) === rootId,
  );
  const ordinal = clones.findIndex((item) => item.id === subpath.id) + 1;
  return `${base}.${Math.max(1, ordinal)}`;
}

/** Resolve a clone chain to the original (non-clone) subpath id. */
export function rootSourceId(subpaths: Subpath[], id: string): string | null {
  const byId = new Map(subpaths.map((subpath) => [subpath.id, subpath]));
  let current = byId.get(id);
  const seen = new Set<string>();
  while (current?.cloneOf) {
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    current = byId.get(current.cloneOf);
  }
  return current?.id ?? null;
}

export function cloneNodes(source: Subpath, offset: Vec2): PathNode[] {
  return source.nodes.map((node) => ({
    x: node.x + offset.x,
    y: node.y + offset.y,
    id: undefined,
    in: node.in ? { x: node.in.x + offset.x, y: node.in.y + offset.y } : undefined,
    out: node.out ? { x: node.out.x + offset.x, y: node.out.y + offset.y } : undefined,
    smooth: node.smooth,
    kind: node.kind,
    fillet: node.fillet,
  }));
}

export function makeClone(
  root: Subpath,
  offset: Vec2,
  groupId: string | null,
): Subpath {
  return {
    id: makeId('path'),
    closed: root.closed,
    seamOffset: root.seamOffset,
    kind: root.kind,
    groupId,
    cloneOf: root.id,
    cloneOffset: { ...offset },
    nodes: cloneNodes(root, offset),
  };
}

function samePoint(a: Vec2 | undefined, b: Vec2 | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.x === b.x && a.y === b.y;
}

function sameNodes(a: PathNode[], b: PathNode[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left.x !== right.x || left.y !== right.y) return false;
    if (!samePoint(left.in, right.in) || !samePoint(left.out, right.out)) return false;
    if (left.kind !== right.kind || left.fillet !== right.fillet) return false;
    if (!!left.smooth !== !!right.smooth) return false;
  }
  return true;
}

/**
 * Rebuild every linked clone from its source plus the stored offset. Clones are
 * read-only mirrors: closed state, seam phase and hole mode follow the source.
 */
export function syncClones(doc: ProjectDoc): ProjectDoc {
  if (!doc.subpaths.some((subpath) => subpath.cloneOf)) return doc;
  const byId = new Map(doc.subpaths.map((subpath) => [subpath.id, subpath]));
  let changed = false;
  const subpaths = doc.subpaths.map((clone) => {
    if (!clone.cloneOf) return clone;
    const sourceId = rootSourceId(doc.subpaths, clone.id);
    const source = sourceId ? byId.get(sourceId) : undefined;
    if (!source || source.id === clone.id || source.cloneOf) return clone;
    const offset = clone.cloneOffset ?? { x: 0, y: 0 };
    const next: Subpath = {
      ...clone,
      nodes: cloneNodes(source, offset),
      closed: source.closed,
      seamOffset: source.seamOffset,
      kind: source.kind,
      constructionMode: source.constructionMode,
      routeMode: source.kind === 'construction' ? undefined : source.routeMode,
      outlineSize: source.kind === 'construction' ? undefined : source.outlineSize,
      colorId: source.kind === 'construction' ? undefined : clone.colorId,
      arcs: undefined,
    };
    // Keep the clone's identity when nothing moved: the worker and the renderer
    // treat an unchanged subpath list as "no geometry change".
    if (
      sameNodes(next.nodes, clone.nodes) &&
      next.closed === clone.closed &&
      next.seamOffset === clone.seamOffset &&
      next.kind === clone.kind &&
      next.constructionMode === clone.constructionMode &&
      next.routeMode === clone.routeMode &&
      next.outlineSize === clone.outlineSize &&
      next.colorId === clone.colorId
    ) {
      return clone;
    }
    changed = true;
    return next;
  });
  return changed ? { ...doc, subpaths } : doc;
}

/** Clone ids that must be removed together with the given sources. */
export function cascadingCloneIds(subpaths: Subpath[], removed: string[]): string[] {
  const ids = new Set(removed);
  let changed = true;
  while (changed) {
    changed = false;
    for (const subpath of subpaths) {
      if (subpath.cloneOf && ids.has(subpath.cloneOf) && !ids.has(subpath.id)) {
        ids.add(subpath.id);
        changed = true;
      }
    }
  }
  return Array.from(ids);
}
