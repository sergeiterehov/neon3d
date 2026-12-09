import type { ProjectDoc, Subpath, TapeRouteMode, TapeSettings } from '../types/project';

/** Only the tape settings matter for routing, so previews can pass a slice. */
type RouteSource = { tape: Pick<TapeSettings, 'routeMode' | 'outlineSize'> };

/** Effective routing mode of a path: its own override or the project default. */
export function pathRouteMode(doc: RouteSource, subpath: Subpath): TapeRouteMode {
  return subpath.routeMode ?? doc.tape.routeMode;
}

/** Effective distance from the path to the middle of its outline ribbon, mm. */
export function pathOutlineSize(doc: RouteSource, subpath: Subpath): number {
  const size = subpath.outlineSize ?? doc.tape.outlineSize;
  return Number.isFinite(size) && size > 0 ? size : 10;
}

export function isOutlinePath(doc: RouteSource, subpath: Subpath): boolean {
  return subpath.kind !== 'construction' && pathRouteMode(doc, subpath) === 'outline';
}

/** True when at least one strip path is routed as an outline. */
export function hasOutlinePaths(doc: RouteSource & { subpaths: Subpath[] }): boolean {
  return doc.subpaths.some((subpath) => isOutlinePath(doc, subpath));
}

/** Strip paths that take part in the tape, in tree order (= priority). */
export function routedPaths(doc: ProjectDoc): Subpath[] {
  return doc.subpaths.filter((subpath) => subpath.kind !== 'construction');
}
