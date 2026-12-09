import type { ProjectDoc } from '../types/project';
import type { FacePoly } from './clipper';
import type { CutPlan } from './cuts';
import type { PlanPayload } from './plan';
import type {
  BaseSettings,
  BuildHole,
  BuildWarning,
  FrameSettings,
  MeshData,
  ModelStats,
  TapeSettings,
  WorkAreaSettings,
} from '../types/project';

export type BuildStage =
  | 'outline'
  | 'frame-groove'
  | 'channel'
  | 'holes'
  | 'base'
  | 'frame'
  | 'pieces';

export interface BuildPath {
  id: string;
  closed: boolean;
  points: [number, number][];
  kind?: 'strip' | 'construction';
}

export interface BuildRequest {
  workArea: WorkAreaSettings;
  base: BaseSettings;
  tape: TapeSettings;
  frame: FrameSettings;
  paths: BuildPath[];
  holes: BuildHole[];
  /** Pre-trimmed LED channel faces when strip auto-split is enabled. */
  channelFaces?: FacePoly[];
  /** Solid region between the two sides of outline tape, used by the tape fill. */
  tapeFill?: FacePoly[];
  /** Print-bed splitting plan; omitted when cutting is disabled. */
  cutPlan?: CutPlan | null;
}

export interface PiecePayload {
  id: string;
  label: string;
  base?: MeshData;
  frame?: MeshData;
  bbox: { min: [number, number, number]; max: [number, number, number] } | null;
}

export interface JointPartPayload {
  id: string;
  kind: 'plate';
  cutId: string;
  mesh: MeshData;
  bbox: { min: [number, number, number]; max: [number, number, number] } | null;
}

export interface BuildPayload {
  base?: MeshData;
  frame?: MeshData;
  pieces?: PiecePayload[];
  jointParts?: JointPartPayload[];
  stats?: ModelStats;
  warnings: BuildWarning[];
}

export type WorkerRequest =
  | { type: 'init' }
  | { type: 'plan'; requestId: number; doc: ProjectDoc; revision: number }
  | { type: 'build'; requestId: number; doc: ProjectDoc; revision: number }
  | {
      type: 'export';
      requestId: number;
      part: 'base' | 'frame' | 'assembly' | 'cutAssembly' | 'piece' | 'plate';
      pieceId?: string;
      body?: 'base' | 'frame';
      format: 'step' | 'stl';
      tolerance?: number;
    };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'plan-result'; requestId: number; payload: PlanPayload }
  | {
      type: 'build-progress';
      requestId: number;
      revision: number;
      stage: BuildStage;
      /** 0…1 share of the finished model. */
      percent: number;
      payload: { base?: MeshData; frame?: MeshData };
    }
  | { type: 'build-result'; requestId: number; revision: number; payload: BuildPayload }
  | { type: 'build-error'; requestId: number; message: string }
  | { type: 'export-result'; requestId: number; buffer: ArrayBuffer }
  | { type: 'export-error'; requestId: number; message: string };
