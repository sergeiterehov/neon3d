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
  setOcctReady: (ready: boolean) => void;
  setBuilding: (building: boolean) => void;
  setError: (error: string | null) => void;
  setResult: (result: {
    base?: MeshData;
    frame?: MeshData;
    pieces?: PiecePayload[];
    jointParts?: JointPartPayload[];
    stats?: ModelStats;
    warnings: BuildWarning[];
    key: string;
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
  setOcctReady: (occtReady) => set({ occtReady }),
  setBuilding: (building) => set({ building }),
  setError: (error) => set({ error }),
  setResult: ({ base, frame, pieces, jointParts, stats, warnings, key }) =>
    set({
      base,
      frame,
      pieces,
      jointParts,
      stats,
      warnings,
      buildKey: key,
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
      error: null,
    }),
}));
