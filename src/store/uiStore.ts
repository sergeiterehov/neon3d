import { create } from 'zustand';
import type { Vec2 } from '../types/project';
import { useProjectStore } from './projectStore';

export type Tool = 'select' | 'pen' | 'arc' | 'cut' | 'ruler';
export type EditorMode = '2d' | '3d';

export interface ArcState {
  center: Vec2 | null;
  start: Vec2 | null;
  cursor: Vec2 | null;
  /** Sweep direction locked by the first cursor move, so the arc never flips past 180°. */
  direction?: 1 | -1;
}

const emptyArc = (): ArcState => ({ center: null, start: null, cursor: null });
export type CameraView = 'front' | 'top' | 'iso';
export type RightTab =
  | 'workArea'
  | 'tape'
  | 'model'
  | 'cut'
  | 'seam'
  | 'path'
  | 'ruler'
  | 'checks';

interface UIStore {
  mode: EditorMode;
  rightTab: RightTab;
  tool: Tool;
  selectedCutId: string | null;
  selectedRulerId: string | null;
  /** Ruler being calibrated in the modal. */
  calibrateRulerId: string | null;
  arc: ArcState;
  view: CameraView;
  viewRequest: number;
  ortho: boolean;
  snapGrid: boolean;
  /** Lightweight marker while dragging a joint slider (no rebuild yet). */
  cutPreview: { cutId: string; position: number } | null;
  /** True while a pointer drag is moving geometry, so the model build waits. */
  dragging: boolean;
  /** Fastening (seam) index being edited for the selected cut. */
  selectedJoint: number;
  /** Part highlighted in the 3D view. */
  selectedPiece: string | null;
  magnet: boolean;
  modal: 'import' | 'export' | 'help' | 'calibrate' | null;
  cursor: { x: number; y: number } | null;
  savedAt: number | null;
  hint: string | null;
  zoom: number;
  setMode: (mode: EditorMode) => void;
  setRightTab: (tab: RightTab) => void;
  setTool: (tool: Tool) => void;
  setSelectedCut: (id: string | null) => void;
  setSelectedRuler: (id: string | null) => void;
  openCalibrate: (id: string) => void;
  setSelectedJoint: (index: number) => void;
  setSelectedPiece: (id: string | null) => void;
  setArc: (patch: Partial<ArcState>) => void;
  resetArc: () => void;
  setView: (view: CameraView) => void;
  setOrtho: (ortho: boolean) => void;
  setSnapGrid: (value: boolean) => void;
  setCutPreview: (preview: { cutId: string; position: number } | null) => void;
  setDragging: (dragging: boolean) => void;
  setMagnet: (value: boolean) => void;
  openModal: (modal: 'import' | 'export' | 'help' | 'calibrate') => void;
  closeModal: () => void;
  setCursor: (cursor: { x: number; y: number } | null) => void;
  /** Path the pen keeps extending during one drawing session. */
  penTargetId: string | null;
  setPenTargetId: (id: string | null) => void;
  /** Context menu opened from the 3D preview, anchored at screen coordinates. */
  canvasMenu: { x: number; y: number; value: string } | null;
  setCanvasMenu: (menu: { x: number; y: number; value: string } | null) => void;
  setSavedAt: (value: number | null) => void;
  setHint: (hint: string | null) => void;
  setZoom: (zoom: number) => void;
}

export const useUIStore = create<UIStore>()((set) => ({
  mode: '2d',
  rightTab: 'workArea',
  tool: 'select',
  selectedCutId: null,
  selectedRulerId: null,
  calibrateRulerId: null,
  arc: emptyArc(),
  // The 3D camera starts in the slight three-quarter view the rig defines.
  view: 'iso',
  viewRequest: 0,
  ortho: true,
  snapGrid: true,
  cutPreview: null,
  dragging: false,
  selectedJoint: 0,
  selectedPiece: null,
  magnet: true,
  modal: null,
  cursor: null,
  penTargetId: null,
  canvasMenu: null,
  savedAt: null,
  hint: null,
  zoom: 1,
  // Each mode keeps its own camera pose in the rig, so switching never moves it.
  setMode: (mode) => set({ mode, ortho: mode === '2d' }),
  setRightTab: (rightTab) => set({ rightTab }),
  setTool: (tool) => {
    // Drawing a cut or a ruler only makes sense with its layer visible.
    if (tool === 'cut') useProjectStore.getState().setLayer('cutMarks', true);
    if (tool === 'ruler') useProjectStore.getState().setLayer('rulers', true);
    set({ tool, arc: emptyArc(), penTargetId: null });
  },
  setSelectedCut: (selectedCutId) => set({ selectedCutId, selectedJoint: 0 }),
  setSelectedRuler: (selectedRulerId) => set({ selectedRulerId }),
  openCalibrate: (id) => set({ calibrateRulerId: id, modal: 'calibrate' }),
  setArc: (patch) => set((state) => ({ arc: { ...state.arc, ...patch } })),
  resetArc: () => set({ arc: emptyArc() }),
  setView: (view) => set((state) => ({ view, viewRequest: state.viewRequest + 1 })),
  setOrtho: (ortho) => set({ ortho }),
  setSnapGrid: (snapGrid) => set({ snapGrid }),
  setCutPreview: (cutPreview) => set({ cutPreview }),
  setDragging: (dragging) => set({ dragging }),
  setSelectedJoint: (selectedJoint) => set({ selectedJoint }),
  setSelectedPiece: (selectedPiece) => set({ selectedPiece }),
  setMagnet: (magnet) => set({ magnet }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null, calibrateRulerId: null }),
  setCursor: (cursor) => set({ cursor }),
  setPenTargetId: (penTargetId) => set({ penTargetId }),
  setCanvasMenu: (canvasMenu) => set({ canvasMenu }),
  setSavedAt: (savedAt) => set({ savedAt }),
  setHint: (hint) => set({ hint }),
  setZoom: (zoom) => set({ zoom }),
}));
