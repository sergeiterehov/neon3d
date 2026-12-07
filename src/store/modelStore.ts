import { create } from 'zustand';
import type { MeshData, ModelStats, BuildWarning } from '../types/project';
import type { JointPartPayload, PiecePayload } from '../geometry/types';

interface ModelStore {
  occtReady: boolean;
  building: boolean;
  error: string | null;
  base?: MeshData;
  frame?: MeshData;
  pieces?: PiecePayload[];
  jointParts?: JointPartPayload[];
  stats?: ModelStats;
  warnings: BuildWarning[];
  lastBuildMs: number | null;
  buildKey: string | null;
  buildRevision: number | null;
  setOcctReady: (ready: boolean) => void;
  setBuilding: (building: boolean) => void;
  setError: (error: string | null) => void;
  /** Drop the previous meshes while a new build is running. */
  startBuild: (revision: number) => void;
  /** Show a partially built model. */
  applyProgress: (revision: number, payload: { base?: MeshData; frame?: MeshData }) => void;
  setResult: (result: {
    base?: MeshData;
    frame?: MeshData;
    pieces?: PiecePayload[];
    jointParts?: JointPartPayload[];
    stats?: ModelStats;
    warnings: BuildWarning[];
    key: string;
    revision?: number;
  }) => void;
  clear: () => void;
}

export const useModelStore = create<ModelStore>()((set) => ({
  occtReady: false,
  building: false,
  error: null,
  warnings: [],
  lastBuildMs: null,
  buildKey: null,
  buildRevision: null,
  setOcctReady: (occtReady) => set({ occtReady }),
  setBuilding: (building) => set({ building }),
  setError: (error) => set({ error }),
  startBuild: (revision) =>
    set({
      base: undefined,
      frame: undefined,
      pieces: undefined,
      jointParts: undefined,
      stats: undefined,
      warnings: [],
      building: true,
      error: null,
      buildRevision: revision,
    }),
  applyProgress: (revision, payload) =>
    set((state) =>
      state.buildRevision !== null && revision < state.buildRevision
        ? state
        : { base: payload.base ?? state.base, frame: payload.frame ?? state.frame },
    ),
  setResult: ({ base, frame, pieces, jointParts, stats, warnings, key, revision }) =>
    set({
      base,
      frame,
      pieces,
      jointParts,
      stats,
      warnings,
      buildKey: key,
      buildRevision: revision ?? null,
      building: false,
      error: null,
      lastBuildMs: stats?.buildMs ?? null,
    }),
  clear: () =>
    set({
      base: undefined,
      frame: undefined,
      pieces: undefined,
      jointParts: undefined,
      stats: undefined,
      warnings: [],
      buildKey: null,
      buildRevision: null,
      error: null,
    }),
}));
