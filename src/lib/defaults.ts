import type { ProjectDoc } from '../types/project';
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
  return {
    ...base,
    ...doc,
    schemaVersion: 1,
    units: 'mm',
    workArea: { ...base.workArea, ...(doc.workArea ?? {}) },
    reference: { ...base.reference, ...(doc.reference ?? {}) },
    tape: { ...base.tape, ...(doc.tape ?? {}) },
    base: { ...base.base, ...(doc.base ?? {}) },
    frame: { ...base.frame, ...(doc.frame ?? {}) },
    subpaths: Array.isArray(doc.subpaths)
      ? doc.subpaths
          .filter((s): s is NonNullable<typeof s> => !!s && Array.isArray(s.nodes) && s.nodes.length > 0)
          .map((s) => ({
            id: s.id || `path-${Math.random().toString(36).slice(2)}`,
            closed: !!s.closed,
            seamOffset: Number.isFinite(s.seamOffset) ? s.seamOffset : 0,
            holeMode: s.holeMode,
            nodes: s.nodes.map((n) => ({
              x: Number(n.x) || 0,
              y: Number(n.y) || 0,
              in: n.in ? { x: Number(n.in.x) || 0, y: Number(n.in.y) || 0 } : undefined,
              out: n.out ? { x: Number(n.out.x) || 0, y: Number(n.out.y) || 0 } : undefined,
              smooth: n.smooth,
            })),
          }))
      : base.subpaths,
  };
}
