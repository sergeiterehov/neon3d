import type { PathArc, ProjectDoc } from '../types/project';
import { syncClones } from '../path/clones';
import { DEFAULT_PALETTE, normalizePalette } from '../path/colors';
import { createSampleSubpath } from '../path/shapes';

export const STORAGE_KEY = 'neon3d.project.v1';

export function createDefaultProject(): ProjectDoc {
  return {
    schemaVersion: 1,
    name: 'Neon sign',
    units: 'mm',
    workArea: {
      width: 600,
      height: 400,
      lockAspect: false,
      gridStep: 1,
    },
    reference: {
      naturalWidth: 0,
      naturalHeight: 0,
      opacity: 0.55,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      visible: true,
    },
    tape: {
      width: 12,
      height: 6,
      cutPitch: 25,
      holeDiameter: 4,
      channelClearance: 0.2,
      defaultHoleMode: 'both',
      snapTolerance: 2,
      palette: [...DEFAULT_PALETTE],
    },
    base: {
      method: 'stroke',
      thickness: 6,
      followWorkArea: true,
      rectWidth: 600,
      rectHeight: 400,
      rectRadius: 20,
      strokeWidth: 30,
      contourOffset: 4,
      channelWidthMode: 'auto',
      channelWidth: 12.4,
      channelDepth: 4.5,
    },
    frame: {
      enabled: true,
      thickness: 4,
      depth: 20,
      edgeLip: 2,
      lapDepth: 1.5,
      glueGap: 0.15,
      cableHoleEnabled: false,
      cableHoleDiameter: 8,
      cableHolePosition: 0.25,
    },
    subpaths: [createSampleSubpath()],
    groups: [],
    stripAutoSplit: false,
  };
}

export function cloneProject(doc: ProjectDoc): ProjectDoc {
  return structuredClone(doc);
}

/** Merge a loaded document with defaults so older/corrupt files still open. */
export function normalizeProject(input: unknown): ProjectDoc {
  const base = createDefaultProject();
  if (!input || typeof input !== 'object') return base;
  const doc = input as Partial<ProjectDoc>;
  const result: ProjectDoc = {
    ...base,
    ...doc,
    schemaVersion: 1,
    units: 'mm',
    workArea: { ...base.workArea, ...(doc.workArea ?? {}) },
    reference: { ...base.reference, ...(doc.reference ?? {}) },
    tape: {
      ...base.tape,
      ...(doc.tape ?? {}),
      palette: normalizePalette(doc.tape?.palette),
    },
    base: { ...base.base, ...(doc.base ?? {}) },
    frame: { ...base.frame, ...(doc.frame ?? {}) },
    subpaths: Array.isArray(doc.subpaths)
      ? doc.subpaths
          .filter((s): s is NonNullable<typeof s> => !!s && Array.isArray(s.nodes) && s.nodes.length > 0)
          .map((s) => {
            const nodes = s.nodes.map((n) => ({
              x: Number(n.x) || 0,
              y: Number(n.y) || 0,
              id: typeof n.id === 'string' && n.id ? n.id : undefined,
              in: n.in ? { x: Number(n.in.x) || 0, y: Number(n.in.y) || 0 } : undefined,
              out: n.out ? { x: Number(n.out.x) || 0, y: Number(n.out.y) || 0 } : undefined,
              smooth: n.smooth,
            }));
            return {
              id: s.id || `path-${Math.random().toString(36).slice(2)}`,
              closed: !!s.closed,
              seamOffset: Number.isFinite(s.seamOffset) ? s.seamOffset : 0,
              holeMode: s.holeMode,
              groupId: typeof s.groupId === 'string' ? s.groupId : null,
              color:
                s.kind === 'construction'
                  ? undefined
                  : typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color)
                    ? s.color
                    : undefined,
              kind: s.kind === 'construction' ? 'construction' : 'strip',
              cloneOf: typeof s.cloneOf === 'string' ? s.cloneOf : undefined,
              cloneOffset:
                s.cloneOffset &&
                Number.isFinite(s.cloneOffset.x) &&
                Number.isFinite(s.cloneOffset.y)
                  ? { x: s.cloneOffset.x, y: s.cloneOffset.y }
                  : undefined,
              nodes,
              arcs: normalizeArcs(s.arcs, nodes),
            };
          })
      : base.subpaths,
    groups: normalizeGroups(doc.groups),
    stripAutoSplit: !!doc.stripAutoSplit,
  };

  const groupIds = new Set(result.groups.map((group) => group.id));
  const pathIds = new Set(result.subpaths.map((subpath) => subpath.id));
  result.subpaths = result.subpaths.map((subpath) => {
    const next =
      subpath.groupId && !groupIds.has(subpath.groupId)
        ? { ...subpath, groupId: null }
        : subpath;
    if (next.cloneOf && (!pathIds.has(next.cloneOf) || next.cloneOf === next.id)) {
      return { ...next, cloneOf: undefined, cloneOffset: undefined };
    }
    return next;
  });
  return syncClones(result);
}

function normalizeArcs(
  input: unknown,
  nodes: { id?: string }[],
): PathArc[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const nodeIds = new Set(nodes.map((node) => node.id).filter((id): id is string => !!id));
  const seen = new Set<string>();
  const arcs: PathArc[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const arc = item as Partial<PathArc>;
    if (typeof arc.id !== 'string' || seen.has(arc.id)) continue;
    if (!arc.center || !Number.isFinite(arc.center.x) || !Number.isFinite(arc.center.y)) continue;
    if (typeof arc.startNodeId !== 'string' || typeof arc.endNodeId !== 'string') continue;
    if (arc.startNodeId === arc.endNodeId) continue;
    if (!nodeIds.has(arc.startNodeId) || !nodeIds.has(arc.endNodeId)) continue;
    if (arc.direction !== 1 && arc.direction !== -1) continue;
    seen.add(arc.id);
    arcs.push({
      id: arc.id,
      center: { x: arc.center.x, y: arc.center.y },
      startNodeId: arc.startNodeId,
      endNodeId: arc.endNodeId,
      direction: arc.direction,
    });
  }
  return arcs.length > 0 ? arcs : undefined;
}

function normalizeGroups(input: unknown): ProjectDoc['groups'] {
  if (!Array.isArray(input)) return [];
  const groups = input
    .filter(
      (group): group is NonNullable<typeof group> =>
        !!group && typeof group === 'object' && typeof group.id === 'string',
    )
    .map((group) => ({
      id: group.id,
      name: typeof group.name === 'string' && group.name.trim() ? group.name : 'Group',
      parentId: typeof group.parentId === 'string' ? group.parentId : null,
    }));
  const ids = new Set(groups.map((group) => group.id));
  const byId = new Map(groups.map((group) => [group.id, group]));
  for (const group of groups) {
    if (group.parentId && !ids.has(group.parentId)) group.parentId = null;
    // Break cycles by walking up the parent chain.
    const seen = new Set<string>([group.id]);
    let parent = group.parentId;
    while (parent) {
      if (seen.has(parent)) {
        group.parentId = null;
        break;
      }
      seen.add(parent);
      parent = byId.get(parent)?.parentId ?? null;
    }
  }
  return groups;
}
