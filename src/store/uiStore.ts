import { create } from 'zustand';

export type Tool = 'select' | 'pen' | 'pan';
export type CameraView = 'front' | 'top' | 'iso';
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
}

interface UIStore {
  tool: Tool;
  view: CameraView;
  viewRequest: number;
  ortho: boolean;
  show: ShowFlags;
  baseDisplay: DisplayMode;
  frameDisplay: DisplayMode;
  showEdges: boolean;
  explode: number;
  snapGrid: boolean;
  snapAngle: boolean;
  magnet: boolean;
  modal: 'import' | 'export' | 'help' | null;
  cursor: { x: number; y: number } | null;
  savedAt: number | null;
  hint: string | null;
  zoom: number;
  setTool: (tool: Tool) => void;
  setView: (view: CameraView) => void;
  setOrtho: (ortho: boolean) => void;
  toggleShow: (key: keyof ShowFlags) => void;
  setBaseDisplay: (mode: DisplayMode) => void;
  setFrameDisplay: (mode: DisplayMode) => void;
  setShowEdges: (show: boolean) => void;
  setExplode: (explode: number) => void;
  setSnapGrid: (value: boolean) => void;
  setSnapAngle: (value: boolean) => void;
  setMagnet: (value: boolean) => void;
  openModal: (modal: 'import' | 'export' | 'help') => void;
  closeModal: () => void;
  setCursor: (cursor: { x: number; y: number } | null) => void;
  setSavedAt: (value: number | null) => void;
  setHint: (hint: string | null) => void;
  setZoom: (zoom: number) => void;
}

export const useUIStore = create<UIStore>()((set) => ({
  tool: 'select',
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
  },
  baseDisplay: 'solid',
  frameDisplay: 'solid',
  showEdges: true,
  explode: 0,
  snapGrid: true,
  snapAngle: true,
  magnet: true,
  modal: null,
  cursor: null,
  savedAt: null,
  hint: null,
  zoom: 1,
  setTool: (tool) => set({ tool }),
  setView: (view) => set((state) => ({ view, viewRequest: state.viewRequest + 1 })),
  setOrtho: (ortho) => set({ ortho }),
  toggleShow: (key) =>
    set((state) => ({ show: { ...state.show, [key]: !state.show[key] } })),
  setBaseDisplay: (baseDisplay) => set({ baseDisplay }),
  setFrameDisplay: (frameDisplay) => set({ frameDisplay }),
  setShowEdges: (showEdges) => set({ showEdges }),
  setExplode: (explode) => set({ explode }),
  setSnapGrid: (snapGrid) => set({ snapGrid }),
  setSnapAngle: (snapAngle) => set({ snapAngle }),
  setMagnet: (magnet) => set({ magnet }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  setCursor: (cursor) => set({ cursor }),
  setSavedAt: (savedAt) => set({ savedAt }),
  setHint: (hint) => set({ hint }),
  setZoom: (zoom) => set({ zoom }),
}));
