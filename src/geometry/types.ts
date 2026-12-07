import type { FacePoly } from './clipper';
import type { CutPlan } from './cuts';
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
  | { type: 'build'; requestId: number; request: BuildRequest }
  | {
      type: 'export';
      requestId: number;
      part: 'base' | 'frame' | 'assembly' | 'cutAssembly' | 'piece' | 'plate';
      pieceId?: string;
      body?: 'base' | 'frame';
      format: 'step' | 'stl';
      tolerance?: number;
      /** Include joint plates in the cut assembly export. */
      includePlates?: boolean;
    };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'build-result'; requestId: number; payload: BuildPayload }
  | { type: 'build-error'; requestId: number; message: string }
  | { type: 'export-result'; requestId: number; buffer: ArrayBuffer }
  | { type: 'export-error'; requestId: number; message: string };
