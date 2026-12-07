import type { ProjectDoc, Subpath, Vec2 } from '../types/project';

/**
 * The path the next pen click will extend, or null when the click starts a new
 * path. Shared by the click handler and the rubber-band preview so both show
 * the same target.
 */
export function penContinuation(
  doc: ProjectDoc,
  activeSubpathId: string | null,
  penTargetId: string | null,
  snapped: Vec2,
  tolerance: number,
): Subpath | null {
  const target =
    penTargetId && activeSubpathId
      ? doc.subpaths.find((sp) => sp.id === penTargetId && !sp.closed && !sp.cloneOf)
      : undefined;
  const candidate = target ?? doc.subpaths.find((sp) => sp.id === activeSubpathId);
  if (!candidate || candidate.closed || candidate.cloneOf) return null;
  if (target) return candidate;
  if (candidate.nodes.length === 0) return candidate;
  const last = candidate.nodes[candidate.nodes.length - 1];
  return Math.hypot(snapped.x - last.x, snapped.y - last.y) <= tolerance ? candidate : null;
}
