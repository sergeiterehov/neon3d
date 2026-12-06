import { create } from 'zustand';
import { produce } from 'immer';
import type { ProjectDoc, Subpath } from '../types/project';
import { cloneProject, createDefaultProject, normalizeProject, STORAGE_KEY } from '../lib/defaults';
import {
  deleteNode,
  fitSubpathsToArea,
  insertNodeAtPoint,
  makeCorner,
  makeSmooth,
  reverseSubpath,
  scaleSubpathToLength,
  setNodeHandle,
  setNodePosition,
  setSubpathClosed,
} from '../path/edit';
import { computeStripMetrics, magnetFitNode } from '../path/strip';

type Recipe = (draft: ProjectDoc) => void;

export interface NodeSelection {
  subpathId: string;
  nodeIndex: number;
}

interface ProjectStore {
  doc: ProjectDoc;
  past: ProjectDoc[];
  future: ProjectDoc[];
  selection: NodeSelection | null;
  activeSubpathId: string | null;
  mutate: (recipe: Recipe, history?: boolean) => void;
  commit: (recipe: Recipe) => void;
  beginHistory: () => void;
  undo: () => void;
  redo: () => void;
  replaceDoc: (doc: ProjectDoc, resetHistory?: boolean) => void;
  selectNode: (subpathId: string, nodeIndex: number) => void;
  clearSelection: () => void;
  setActiveSubpath: (id: string | null) => void;
  setNodePosition: (id: string, index: number, x: number, y: number, history?: boolean) => void;
  setNodeHandle: (id: string, index: number, which: 'in' | 'out', x: number, y: number) => void;
  deleteNodeAt: (id: string, index: number) => void;
  insertNodeAt: (id: string, x: number, y: number) => void;
  setNodeSmooth: (id: string, index: number, smooth: boolean) => void;
  toggleClosed: (id: string) => void;
  reverse: (id: string) => void;
  setSeamOffset: (id: string, value: number, history?: boolean) => void;
  setHoleMode: (id: string, mode: Subpath['holeMode']) => void;
  setSubpaths: (subpaths: Subpath[], history?: boolean) => void;
  fitPathsToWorkArea: () => void;
  fitSubpathToPitch: (id: string, pitch: number) => boolean;
  applyMagnet: (id: string, index: number, pitch: number, tolerance: number) => boolean;
}

function loadInitial(): ProjectDoc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeProject(JSON.parse(raw));
  } catch {
    // ignore corrupt drafts
  }
  return createDefaultProject();
}

function replaceSubpath(doc: ProjectDoc, id: string, next: Subpath | null): ProjectDoc {
  return {
    ...doc,
    subpaths: next
      ? doc.subpaths.map((sp) => (sp.id === id ? next : sp))
      : doc.subpaths.filter((sp) => sp.id !== id),
  };
}

export const useProjectStore = create<ProjectStore>()((set, get) => ({
  doc: loadInitial(),
  past: [],
  future: [],
  selection: null,
  activeSubpathId: null,
  mutate: (recipe, history = false) =>
    set((state) => {
      const past = history
        ? [...state.past.slice(-79), cloneProject(state.doc)]
        : state.past;
      const future = history ? [] : state.future;
      return { doc: produce(state.doc, recipe), past, future };
    }),
  commit: (recipe) => {
    get().beginHistory();
    set((state) => ({ doc: produce(state.doc, recipe) }));
  },
  beginHistory: () =>
    set((state) => ({
      past: [...state.past.slice(-79), cloneProject(state.doc)],
      future: [],
    })),
  undo: () =>
    set((state) => {
      const previous = state.past[state.past.length - 1];
      if (!previous) return {};
      return {
        doc: previous,
        past: state.past.slice(0, -1),
        future: [cloneProject(state.doc), ...state.future].slice(0, 80),
        selection: null,
      };
    }),
  redo: () =>
    set((state) => {
      const next = state.future[0];
      if (!next) return {};
      return {
        doc: next,
        past: [...state.past, cloneProject(state.doc)].slice(-80),
        future: state.future.slice(1),
        selection: null,
      };
    }),
  replaceDoc: (doc, resetHistory = true) =>
    set((state) => ({
      doc: cloneProject(doc),
      past: resetHistory ? [] : state.past,
      future: resetHistory ? [] : state.future,
      selection: null,
      activeSubpathId: doc.subpaths[0]?.id ?? null,
    })),
  selectNode: (subpathId, nodeIndex) =>
    set({ selection: { subpathId, nodeIndex }, activeSubpathId: subpathId }),
  clearSelection: () => set({ selection: null }),
  setActiveSubpath: (activeSubpathId) => set({ activeSubpathId }),
  setNodePosition: (id, index, x, y, history = false) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return;
    const next = setNodePosition(subpath, index, x, y);
    get().mutate((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    }, history);
  },
  setNodeHandle: (id, index, which, x, y) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return;
    const next = setNodeHandle(subpath, index, which, { x, y });
    get().mutate((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
  },
  deleteNodeAt: (id, index) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return;
    const next = deleteNode(subpath, index);
    get().commit((draft) => {
      draft.subpaths = next
        ? draft.subpaths.map((sp) => (sp.id === id ? next : sp))
        : draft.subpaths.filter((sp) => sp.id !== id);
    });
    set({ selection: null });
  },
  insertNodeAt: (id, x, y) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return;
    const result = insertNodeAtPoint(subpath, { x, y });
    if (!result) return;
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? result.subpath : sp));
    });
    set({ selection: { subpathId: id, nodeIndex: result.index } });
  },
  setNodeSmooth: (id, index, smooth) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return;
    const next = smooth ? makeSmooth(subpath, index) : makeCorner(subpath, index);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
  },
  toggleClosed: (id) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return;
    const next = setSubpathClosed(subpath, !subpath.closed);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
    set({ selection: null });
  },
  reverse: (id) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return;
    const next = reverseSubpath(subpath);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
    set({ selection: null });
  },
  setSeamOffset: (id, value, history = true) => {
    get().mutate((draft) => {
      const subpath = draft.subpaths.find((sp) => sp.id === id);
      if (subpath) subpath.seamOffset = value;
    }, history);
  },
  setHoleMode: (id, mode) => {
    get().commit((draft) => {
      const subpath = draft.subpaths.find((sp) => sp.id === id);
      if (subpath) subpath.holeMode = mode;
    });
  },
  setSubpaths: (subpaths, history = true) => {
    get().mutate((draft) => {
      draft.subpaths = subpaths;
    }, history);
    set((state) => ({
      activeSubpathId:
        state.activeSubpathId && subpaths.some((sp) => sp.id === state.activeSubpathId)
          ? state.activeSubpathId
          : subpaths[0]?.id ?? null,
      selection: null,
    }));
  },
  fitPathsToWorkArea: () => {
    const { doc } = get();
    const next = fitSubpathsToArea(doc.subpaths, doc.workArea.width, doc.workArea.height);
    get().setSubpaths(next);
  },
  fitSubpathToPitch: (id, pitch) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return false;
    const metrics = computeStripMetrics(subpath, pitch);
    if (metrics.fits) return true;
    const next = scaleSubpathToLength(subpath, metrics.targetLength);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
    return true;
  },
  applyMagnet: (id, index, pitch, tolerance) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath) return false;
    const result = magnetFitNode(subpath, index, pitch, tolerance);
    if (!result || !result.fitted) return false;
    const next = replaceSubpath(get().doc, id, result.subpath);
    set({ doc: next });
    return true;
  },
}));

export { loadInitial };
