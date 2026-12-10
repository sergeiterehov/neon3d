import { create } from 'zustand';
import type { Vec2 } from '../types/project';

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
export type RightTab = 'workArea' | 'tape' | 'model' | 'cut' | 'path' | 'ruler' | 'checks';
export type DisplayMode = 'solid' | 'ghost' | 'hidden';

export interface ShowFlags {
  grid: boolean;
  guides: boolean;
  reference: boolean;
  base: boolean;
  frame: boolean;
  path: boolean;
  cutMarks: boolean;
  holes: boolean;
  rulers: boolean;
  baseContour: boolean;
  channelContour: boolean;
  tape: boolean;
  glow: boolean;
}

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
  show: ShowFlags;
  baseDisplay: DisplayMode;
  frameDisplay: DisplayMode;
  showEdges: boolean;
  modelOpacity: number;
  overlayOpacity: number;
  explode: number;
  snapGrid: boolean;
  snapAngle: boolean;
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
  setModelOpacity: (value: number) => void;
  setOverlayOpacity: (value: number) => void;
  setView: (view: CameraView) => void;
  setOrtho: (ortho: boolean) => void;
  toggleShow: (key: keyof ShowFlags) => void;
  setBaseDisplay: (mode: DisplayMode) => void;
  setFrameDisplay: (mode: DisplayMode) => void;
  setShowEdges: (show: boolean) => void;
  setExplode: (explode: number) => void;
  setSnapGrid: (value: boolean) => void;
  setCutPreview: (preview: { cutId: string; position: number } | null) => void;
  setDragging: (dragging: boolean) => void;
  setSnapAngle: (value: boolean) => void;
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
  view: 'front',
  viewRequest: 0,
  ortho: true,
  show: {
    grid: true,
    guides: true,
    reference: true,
    base: true,
    frame: true,
    path: true,
    cutMarks: true,
    holes: true,
    rulers: true,
    baseContour: true,
    channelContour: true,
    tape: true,
    glow: true,
  },
  baseDisplay: 'solid',
  frameDisplay: 'solid',
  showEdges: true,
  modelOpacity: 1,
  overlayOpacity: 0.9,
  explode: 0,
  snapGrid: true,
  snapAngle: true,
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
  setMode: (mode) =>
    set((state) => ({
      mode,
      ...(mode === '2d'
        ? { view: 'front' as CameraView, viewRequest: state.viewRequest + 1, ortho: true }
        : {}),
    })),
  setRightTab: (rightTab) => set({ rightTab }),
  setTool: (tool) =>
    set((state) => ({
      tool,
      arc: emptyArc(),
      penTargetId: null,
      // Drawing a cut or a ruler only makes sense with its lines visible.
      show:
        tool === 'cut'
          ? { ...state.show, cutMarks: true }
          : tool === 'ruler'
            ? { ...state.show, rulers: true }
            : state.show,
    })),
  setSelectedCut: (selectedCutId) => set({ selectedCutId, selectedJoint: 0 }),
  setSelectedRuler: (selectedRulerId) => set({ selectedRulerId }),
  openCalibrate: (id) => set({ calibrateRulerId: id, modal: 'calibrate' }),
  setArc: (patch) => set((state) => ({ arc: { ...state.arc, ...patch } })),
  resetArc: () => set({ arc: emptyArc() }),
  setModelOpacity: (modelOpacity) => set({ modelOpacity }),
  setOverlayOpacity: (overlayOpacity) => set({ overlayOpacity }),
  setView: (view) => set((state) => ({ view, viewRequest: state.viewRequest + 1 })),
  setOrtho: (ortho) => set({ ortho }),
  toggleShow: (key) =>
    set((state) => ({ show: { ...state.show, [key]: !state.show[key] } })),
  setBaseDisplay: (baseDisplay) => set({ baseDisplay }),
  setFrameDisplay: (frameDisplay) => set({ frameDisplay }),
  setShowEdges: (showEdges) => set({ showEdges }),
  setExplode: (explode) => set({ explode }),
  setSnapGrid: (snapGrid) => set({ snapGrid }),
  setCutPreview: (cutPreview) => set({ cutPreview }),
  setDragging: (dragging) => set({ dragging }),
  setSelectedJoint: (selectedJoint) => set({ selectedJoint }),
  setSelectedPiece: (selectedPiece) => set({ selectedPiece }),
  setSnapAngle: (snapAngle) => set({ snapAngle }),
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
