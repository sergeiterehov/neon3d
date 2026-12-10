import { create } from 'zustand';
import { produce } from 'immer';
import type {
  ConstructionMode,
  CutLine,
  CutSeamOverride,
  CutSeamSettings,
  NodeKind,
  PathArc,
  PathGroup,
  ProjectDoc,
  SnappingSettings,
  Subpath,
  TapeRouteMode,
  Vec2,
  ViewLayers,
  ViewSettings,
} from '../types/project';
import { cloneProject, createDefaultProject, normalizeProject, STORAGE_KEY } from '../lib/defaults';
import { scaleDocumentPoints } from '../path/scale';
import i18n from '../i18n';
import {
  deleteNode,
  fitSubpathsToArea,
  insertNodeAtPoint,
  makeCorner,
  makeFillet,
  makeSmooth,
  reverseSubpath,
  scaleSubpathToLength,
  setNodeHandle,
  setNodePosition,
  setSubpathClosed,
  setNodeCurve,
  splitSubpathAtNode,
  tangentCurve,
  translateSubpath,
} from '../path/edit';
import { computeStripMetrics, magnetFitNode } from '../path/strip';
import { computeTapeRuns } from '../geometry/runs';
import { seamAt } from '../geometry/cuts';
import { effectivePathIds, topLevelGroups, descendantGroupIds, descendantPathIds } from '../path/groups';
import {
  angleOf,
  arcNodesFromCenter,
  minorArcDirection,
  rebuildArc,
  signedSweep,
  translateArc,
} from '../path/arc';
import { joinSubpaths } from '../path/join';
import { cascadingCloneIds, makeClone, rootSourceId, syncClones } from '../path/clones';
import {
  MAX_PALETTE_SIZE,
  activeColorId,
  isHexColor,
  paletteEntry,
  paletteOf,
} from '../path/colors';
import { makeId } from '../lib/id';
import { fittedImageSize } from '../lib/image';

type Recipe = (draft: ProjectDoc) => void;

export interface NodeSelection {
  subpathId: string;
  nodeIndex: number;
}

/**
 * Where a node dragged in the object tree lands: inside a group (or back at the root),
 * or next to a sibling of the same kind.
 */
export type TreeNodeDrop =
  | { type: 'into'; groupId: string | null }
  | { type: 'before' | 'after'; kind: 'path' | 'group'; id: string };

interface ProjectStore {
  doc: ProjectDoc;
  past: ProjectDoc[];
  future: ProjectDoc[];
  selection: NodeSelection | null;
  selectedPathIds: string[];
  selectedGroupIds: string[];
  activeSubpathId: string | null;
  mutate: (recipe: Recipe, history?: boolean) => void;
  commit: (recipe: Recipe) => void;
  beginHistory: () => void;
  undo: () => void;
  redo: () => void;
  replaceDoc: (doc: ProjectDoc, resetHistory?: boolean) => void;
  selectNode: (subpathId: string, nodeIndex: number) => void;
  selectPath: (id: string, additive?: boolean) => void;
  selectGroup: (id: string, additive?: boolean) => void;
  selectPaths: (ids: string[]) => void;
  clearSelection: () => void;
  setActiveSubpath: (id: string | null) => void;
  duplicateSelection: () => void;
  /** Copy the source of a linked clone into an independent path next to the clone. */
  duplicateSourceOf: (cloneId: string) => void;
  cloneSelection: () => void;
  deleteSelection: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  moveSelectionBy: (dx: number, dy: number, history?: boolean) => void;
  joinSelectedPaths: () => boolean;
  /** Replace a path with one path per tape run it lays; needs two runs or more. */
  splitPathRuns: (id: string) => boolean;
  /** Make a linked clone a standalone path, keeping the colour it shows. */
  detachClone: (id: string) => boolean;
  setCutEnabled: (value: boolean) => void;
  setCutPrinter: (patch: Partial<ProjectDoc['cut']['printer']>) => void;
  setCutMinPiece: (value: number) => void;
  setCutGap: (value: number) => void;
  /** The back-wall joint switch and its cut offset. */
  setCutFrameJoint: (patch: Partial<ProjectDoc['cut']['frame']>) => void;
  /** Resize the work area; with `scaleModel` the drawing scales with it. */
  setWorkAreaScaleModel: (value: boolean) => void;
  setWorkAreaSize: (size: { width?: number; height?: number }) => void;
  addRuler: (a: Vec2, b: Vec2) => string;
  setRulerPoint: (id: string, which: 'a' | 'b', point: Vec2, history?: boolean) => void;
  setRulerPoints: (id: string, a: Vec2, b: Vec2, history?: boolean) => void;
  deleteRuler: (id: string) => void;
  /** Set the true length of a ruler and scale everything by the same factor. */
  calibrateRuler: (id: string, length: number) => void;
  addCut: (a: Vec2, b: Vec2) => string;
  updateCut: (id: string, patch: Partial<Pick<CutLine, 'a' | 'b'>>) => void;
  /** Frame cut offset of one cut; cleared it follows the project value again. */
  setCutFrameOffset: (id: string, value: number | undefined) => void;
  /** Write or clear one seam override; `undefined` restores the template value. */
  setCutSeam: (id: string, patch: Partial<CutSeamSettings>, seam?: number) => void;
  /** Project-wide seam template; also repaints every cut that follows it. */
  setCutSeamDefault: (patch: Partial<CutSeamSettings>) => void;
  /** Copy one seam's dovetail settings to every seam of the cut. */
  applyCutSeamToAll: (id: string, seam?: number) => void;
  deleteCut: (id: string) => void;
  setCuts: (lines: { a: Vec2; b: Vec2 }[]) => void;
  /** Display settings are part of the project; they never enter the undo history. */
  updateView: (patch: Partial<ViewSettings>) => void;
  setSnapping: (patch: Partial<SnappingSettings>) => void;
  setLayer: (key: keyof ViewLayers, value: boolean) => void;
  toggleLayer: (key: keyof ViewLayers) => void;
  setReferenceOpacity: (value: number, history?: boolean) => void;
  setPathColor: (id: string, colorId: string | null) => void;
  /** Paint several paths at once, in one history entry. */
  setPathsColor: (ids: string[], colorId: string | null) => void;
  setPathsRouteMode: (ids: string[], mode: TapeRouteMode | null) => void;
  setPathsOutlineSize: (ids: string[], value: number | null) => void;
  /** Construction lines only: how they shape the base, in one history entry. */
  setPathsConstructionMode: (ids: string[], mode: ConstructionMode) => void;
  setPathKind: (id: string, kind: 'strip' | 'construction') => void;
  renamePath: (id: string, name: string) => void;
  renameGroup: (id: string, name: string) => void;
  /** Project-wide tape routing mode. */
  setTapeRouteMode: (mode: TapeRouteMode) => void;
  setTapeOutlineSize: (value: number) => void;
  /** Per-path routing override; `null` inherits the project mode. */
  setPathRouteMode: (id: string, mode: TapeRouteMode | null) => void;
  setPathOutlineSize: (id: string, value: number | null) => void;
  /** Drag & drop in the object tree: reorder or move into a group. */
  moveTreeNode: (
    source: { kind: 'path' | 'group'; id: string },
    drop: TreeNodeDrop,
  ) => void;
  /** Recolour one palette entry; every path that references it follows. */
  setPaletteColor: (colorId: string, value: string) => void;
  /** Append an entry and return its id; null when the palette is full. */
  addPaletteColor: (value: string) => string | null;
  /** Drop an entry, moving its paths to another one; the last entry stays. */
  removePaletteColor: (colorId: string, replacementId: string) => boolean;
  /** Set the current palette entry and paint the selection with it. */
  setActiveColor: (colorId: string) => void;
  addArc: (
    center: Vec2,
    start: Vec2,
    end: Vec2,
    attachToId: string | null,
    direction?: 1 | -1,
  ) => string | null;
  moveArcCenter: (subpathId: string, arcId: string, x: number, y: number, history?: boolean) => void;
  /** Bake parametric arcs into plain cubic segments. */
  detachArcs: (subpathId: string, history?: boolean) => void;
  /** Set the radius of one parametric arc, keeping its start/end angles. */
  setArcRadius: (subpathId: string, arcId: string, radius: number, history?: boolean) => void;
  setNodePosition: (id: string, index: number, x: number, y: number, history?: boolean) => void;
  setNodeHandle: (id: string, index: number, which: 'in' | 'out', x: number, y: number) => void;
  deleteNodeAt: (id: string, index: number) => void;
  insertNodeAt: (id: string, x: number, y: number) => void;
  setNodeKind: (id: string, index: number, kind: NodeKind) => void;
  /** Angle (degrees) and handle length (mm) of a smooth node. */
  setNodeCurve: (id: string, index: number, angle: number, tension: number) => void;
  /** Aim the handles so the curve flows through the neighbours. */
  fitNodeTangent: (id: string, index: number) => void;
  setNodeFillet: (id: string, index: number, radius: number, history?: boolean) => void;
  /** Break the path at a node: two paths for open, one open path for a loop. */
  splitAtNode: (id: string, index: number) => void;
  toggleClosed: (id: string) => void;
  reverse: (id: string) => void;
  setSeamOffset: (id: string, value: number, history?: boolean) => void;
  setSubpaths: (subpaths: Subpath[], history?: boolean) => void;
  fitPathsToWorkArea: () => void;
  fitSelectionToWorkArea: () => void;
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

/** Copy of the document with one clone turned into a standalone path. */
function detachCloneInDoc(doc: ProjectDoc, id: string): ProjectDoc {
  const clone = doc.subpaths.find((subpath) => subpath.id === id);
  if (!clone?.cloneOf) return doc;
  const root = doc.subpaths.find(
    (subpath) => subpath.id === rootSourceId(doc.subpaths, id),
  );
  const rest: Subpath = { ...clone };
  delete rest.cloneOf;
  delete rest.cloneOffset;
  const detached: Subpath = {
    ...rest,
    nodes: rest.nodes.map((node) => ({ ...node })),
    arcs: rest.arcs?.map((arc) => ({ ...arc })),
    // Keep the colour the clone was showing: its own entry or the source's.
    colorId:
      rest.kind === 'construction' ? undefined : rest.colorId ?? root?.colorId,
    routeMode: rest.routeMode ?? root?.routeMode ?? null,
    outlineSize: rest.outlineSize ?? root?.outlineSize ?? null,
  };
  return replaceSubpath(doc, id, detached);
}

/**
 * Undo/redo restores geometry, not the selection: keep the current one while the
 * restored document still holds it, so undoing a node edit keeps editing that node.
 */
function keepSelection(
  doc: ProjectDoc,
  state: Pick<ProjectStore, 'selection' | 'selectedPathIds' | 'selectedGroupIds' | 'activeSubpathId'>,
): Pick<ProjectStore, 'selection' | 'selectedPathIds' | 'selectedGroupIds' | 'activeSubpathId'> {
  const byId = new Map(doc.subpaths.map((subpath) => [subpath.id, subpath]));
  const groupIds = new Set(doc.groups.map((group) => group.id));
  const selected = state.selection ? byId.get(state.selection.subpathId) : undefined;
  const node = state.selection ? selected?.nodes[state.selection.nodeIndex] : undefined;
  return {
    selection: node && !selected?.cloneOf ? state.selection : null,
    selectedPathIds: state.selectedPathIds.filter((id) => byId.has(id)),
    selectedGroupIds: state.selectedGroupIds.filter((id) => groupIds.has(id)),
    activeSubpathId:
      state.activeSubpathId && byId.has(state.activeSubpathId) ? state.activeSubpathId : null,
  };
}

export const useProjectStore = create<ProjectStore>()((set, get) => ({
  doc: loadInitial(),
  past: [],
  future: [],
  selection: null,
  selectedPathIds: [],
  selectedGroupIds: [],
  activeSubpathId: null,
  mutate: (recipe, history = false) =>
    set((state) => {
      const past = history
        ? [...state.past.slice(-79), cloneProject(state.doc)]
        : state.past;
      const future = history ? [] : state.future;
      return { doc: syncClones(produce(state.doc, recipe)), past, future };
    }),
  commit: (recipe) => {
    get().beginHistory();
    set((state) => ({ doc: syncClones(produce(state.doc, recipe)) }));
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
      const doc = syncClones(previous);
      return {
        doc,
        past: state.past.slice(0, -1),
        future: [cloneProject(state.doc), ...state.future].slice(0, 80),
        ...keepSelection(doc, state),
      };
    }),
  redo: () =>
    set((state) => {
      const next = state.future[0];
      if (!next) return {};
      const doc = syncClones(next);
      return {
        doc,
        past: [...state.past, cloneProject(state.doc)].slice(-80),
        future: state.future.slice(1),
        ...keepSelection(doc, state),
      };
    }),
  replaceDoc: (doc, resetHistory = true) =>
    set((state) => ({
      doc: syncClones(cloneProject(doc)),
      past: resetHistory ? [] : state.past,
      future: resetHistory ? [] : state.future,
      selection: null,
      selectedPathIds: [],
      selectedGroupIds: [],
      activeSubpathId: doc.subpaths[0]?.id ?? null,
    })),
  selectNode: (subpathId, nodeIndex) => {
    const subpath = get().doc.subpaths.find((item) => item.id === subpathId);
    if (!subpath || subpath.cloneOf) return;
    set({
      selection: { subpathId, nodeIndex },
      activeSubpathId: subpathId,
      selectedPathIds: [subpathId],
      selectedGroupIds: [],
    });
  },
  selectPath: (id, additive = false) =>
    set((state) => {
      if (!state.doc.subpaths.some((subpath) => subpath.id === id)) return {};
      const pathIds = additive
        ? state.selectedPathIds.includes(id)
          ? state.selectedPathIds.filter((current) => current !== id)
          : [...state.selectedPathIds, id]
        : [id];
      return {
        selectedPathIds: pathIds,
        selectedGroupIds: additive ? state.selectedGroupIds : [],
        selection: null,
        activeSubpathId: id,
      };
    }),
  selectGroup: (id, additive = false) =>
    set((state) => {
      const group = state.doc.groups.find((item) => item.id === id);
      if (!group) return {};
      const groupIds = additive
        ? state.selectedGroupIds.includes(id)
          ? state.selectedGroupIds.filter((current) => current !== id)
          : [...state.selectedGroupIds, id]
        : [id];
      const firstPath = descendantPathIds(state.doc.groups, state.doc.subpaths, id)[0] ?? null;
      return {
        selectedGroupIds: groupIds,
        selectedPathIds: additive ? state.selectedPathIds : [],
        selection: null,
        activeSubpathId: firstPath ?? state.activeSubpathId,
      };
    }),
  selectPaths: (ids) =>
    set((state) => {
      const valid = ids.filter((id) => state.doc.subpaths.some((subpath) => subpath.id === id));
      return {
        selectedPathIds: valid,
        selectedGroupIds: [],
        selection: null,
        activeSubpathId: valid[0] ?? state.activeSubpathId,
      };
    }),
  clearSelection: () => set({ selection: null, selectedPathIds: [], selectedGroupIds: [] }),
  setActiveSubpath: (activeSubpathId) => set({ activeSubpathId }),
  duplicateSelection: () => {
    const { doc, selectedPathIds, selectedGroupIds } = get();
    if (!selectedPathIds.length && !selectedGroupIds.length) return;
    const groupOnly =
      selectedGroupIds.length === 1 && selectedPathIds.length === 0
        ? doc.groups.find((group) => group.id === selectedGroupIds[0])
        : undefined;
    if (groupOnly) {
      const clone = cloneGroupTree(doc, groupOnly.id, MOVE_STEP, -MOVE_STEP);
      get().commit((draft) => {
        draft.groups = [...draft.groups, ...clone.groups];
        draft.subpaths = [...draft.subpaths, ...clone.subpaths];
      });
      set({
        selectedGroupIds: [clone.rootId],
        selectedPathIds: [],
        selection: null,
        activeSubpathId: clone.subpaths[0]?.id ?? null,
      });
      return;
    }
    const ids = effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds);
    const originals = doc.subpaths.filter((subpath) => ids.includes(subpath.id));
    if (!originals.length) return;
    const clones = originals.map((subpath) => {
      if (subpath.cloneOf) {
        const rootId = rootSourceId(doc.subpaths, subpath.id);
        const root = doc.subpaths.find((item) => item.id === rootId);
        if (root) {
          const offset = subpath.cloneOffset ?? { x: 0, y: 0 };
          return nameClone(
            makeClone(
              root,
              { x: offset.x + MOVE_STEP, y: offset.y - MOVE_STEP },
              subpath.groupId ?? null,
            ),
          );
        }
      }
      return offsetClone(subpath, MOVE_STEP, -MOVE_STEP, subpath.groupId ?? null);
    });
    get().commit((draft) => {
      draft.subpaths = [...draft.subpaths, ...clones];
    });
    set({
      selectedPathIds: clones.map((subpath) => subpath.id),
      selectedGroupIds: [],
      selection: null,
      activeSubpathId: clones[0]?.id ?? null,
    });
  },
  duplicateSourceOf: (cloneId) => {
    const { doc } = get();
    const clone = doc.subpaths.find((subpath) => subpath.id === cloneId);
    if (!clone?.cloneOf) return;
    const rootId = rootSourceId(doc.subpaths, clone.id);
    const root = doc.subpaths.find((subpath) => subpath.id === rootId);
    if (!root) return;
    // A duplicate of a clone is a free path: it copies the source geometry and
    // lands next to the clone the user is looking at.
    const offset = clone.cloneOffset ?? { x: 0, y: 0 };
    const copy = offsetClone(
      root,
      offset.x + MOVE_STEP,
      offset.y - MOVE_STEP,
      clone.groupId ?? null,
    );
    get().commit((draft) => {
      const index = draft.subpaths.findIndex((subpath) => subpath.id === cloneId);
      draft.subpaths.splice(index < 0 ? draft.subpaths.length : index + 1, 0, copy);
    });
    set({
      selectedPathIds: [copy.id],
      selectedGroupIds: [],
      selection: null,
      activeSubpathId: copy.id,
    });
  },
  updateView: (patch) => {
    get().mutate((draft) => {
      draft.view = { ...draft.view, ...patch };
    }, false);
  },
  setSnapping: (patch) => {
    get().mutate((draft) => {
      draft.snapping = { ...draft.snapping, ...patch };
    }, false);
  },
  setLayer: (key, value) => {
    get().mutate((draft) => {
      draft.view.layers[key] = value;
    }, false);
  },
  toggleLayer: (key) => {
    get().mutate((draft) => {
      draft.view.layers[key] = !draft.view.layers[key];
    }, false);
  },
  setReferenceOpacity: (value, history = false) => {
    get().mutate((draft) => {
      draft.reference.opacity = Math.min(1, Math.max(0.05, value));
    }, history);
  },
  setPathColor: (id, colorId) => {
    const subpath = get().doc.subpaths.find((item) => item.id === id);
    if (!subpath || subpath.kind === 'construction') return;
    get().commit((draft) => {
      const target = draft.subpaths.find((item) => item.id === id);
      if (!target) return;
      if (colorId) target.colorId = colorId;
      else delete target.colorId;
    });
  },
  setPathsColor: (ids, colorId) => {
    get().commit((draft) => {
      for (const id of ids) {
        const target = draft.subpaths.find((item) => item.id === id);
        if (!target || target.kind === 'construction') continue;
        if (colorId) target.colorId = colorId;
        else delete target.colorId;
      }
    });
  },
  setPathsRouteMode: (ids, mode) => {
    get().commit((draft) => {
      for (const id of ids) {
        const target = draft.subpaths.find((item) => item.id === id);
        if (!target || target.kind === 'construction') continue;
        if (mode) target.routeMode = mode;
        else delete target.routeMode;
      }
    });
  },
  setPathsOutlineSize: (ids, value) => {
    get().commit((draft) => {
      for (const id of ids) {
        const target = draft.subpaths.find((item) => item.id === id);
        if (!target || target.kind === 'construction') continue;
        if (value === null) delete target.outlineSize;
        else target.outlineSize = value;
      }
    });
  },
  setPathsConstructionMode: (ids, mode) => {
    get().commit((draft) => {
      for (const id of ids) {
        const target = draft.subpaths.find((item) => item.id === id);
        if (!target || target.kind !== 'construction') continue;
        if (mode === 'base') delete target.constructionMode;
        else target.constructionMode = mode;
      }
    });
  },
  renamePath: (id, name) => {
    get().commit((draft) => {
      const subpath = draft.subpaths.find((item) => item.id === id);
      if (subpath) subpath.name = name.trim().slice(0, 60) || undefined;
    });
  },
  renameGroup: (id, name) => {
    const trimmed = name.trim().slice(0, 60);
    get().commit((draft) => {
      const group = draft.groups.find((item) => item.id === id);
      if (group) group.name = trimmed || i18n.t('path.defaultGroupName');
    });
  },
  setTapeRouteMode: (mode) => {
    get().commit((draft) => {
      draft.tape.routeMode = mode;
    });
  },
  setTapeOutlineSize: (value) => {
    if (!Number.isFinite(value) || value <= 0) return;
    get().commit((draft) => {
      draft.tape.outlineSize = Math.min(200, Math.max(0.5, value));
    });
  },
  setPathRouteMode: (id, mode) => {
    const subpath = get().doc.subpaths.find((item) => item.id === id);
    if (!subpath || subpath.kind === 'construction') return;
    get().commit((draft) => {
      const target = draft.subpaths.find((item) => item.id === id);
      if (!target) return;
      if (mode) target.routeMode = mode;
      else delete target.routeMode;
      // Clones follow their source, so a mode change there is meaningless.
      for (const clone of draft.subpaths) {
        if (clone.cloneOf && rootSourceId(draft.subpaths, clone.id) === id) {
          delete clone.routeMode;
          delete clone.outlineSize;
        }
      }
    });
  },
  setPathOutlineSize: (id, value) => {
    const subpath = get().doc.subpaths.find((item) => item.id === id);
    if (!subpath || subpath.kind === 'construction') return;
    get().commit((draft) => {
      const target = draft.subpaths.find((item) => item.id === id);
      if (!target) return;
      if (value && Number.isFinite(value) && value > 0) {
        target.outlineSize = Math.min(200, Math.max(0.5, value));
      } else {
        delete target.outlineSize;
      }
      for (const clone of draft.subpaths) {
        if (clone.cloneOf && rootSourceId(draft.subpaths, clone.id) === id) {
          delete clone.outlineSize;
        }
      }
    });
  },
  moveTreeNode: (source, drop) => {
    const { doc } = get();

    // Resolve the destination parent and, for sibling drops, the anchor row.
    let parentId: string | null;
    let anchor: { kind: 'path' | 'group'; id: string } | null = null;
    if (drop.type === 'into') {
      parentId = drop.groupId;
    } else {
      anchor = { kind: drop.kind, id: drop.id };
      if (drop.kind === 'group') {
        const group = doc.groups.find((item) => item.id === drop.id);
        if (!group) return;
        parentId = group.parentId ?? null;
      } else {
        const subpath = doc.subpaths.find((item) => item.id === drop.id);
        if (!subpath) return;
        parentId = subpath.groupId ?? null;
      }
      if (anchor.kind === source.kind && anchor.id === source.id) return;
    }
    if (source.kind === 'group') {
      if (parentId === source.id) return;
      if (parentId && descendantGroupIds(doc.groups, source.id).has(parentId)) return;
    }

    const appendIndex = <T extends { id: string }>(list: T[], pick: (item: T) => boolean) => {
      const found = list.map((item) => pick(item)).lastIndexOf(true);
      return found >= 0 ? found + 1 : list.length;
    };

    get().commit((draft) => {
      if (source.kind === 'path') {
        const path = draft.subpaths.find((item) => item.id === source.id);
        if (!path) return;
        const moved = path;
        moved.groupId = parentId;
        const rest = draft.subpaths.filter((item) => item.id !== source.id);
        let index: number;
        if (anchor?.kind === 'path') {
          const at = rest.findIndex((item) => item.id === anchor?.id);
          if (at < 0) return;
          index = drop.type === 'after' ? at + 1 : at;
        } else if (anchor?.kind === 'group') {
          // A path dropped on a group row goes to the top of that group's paths.
          const anchorGroup = draft.groups.find((item) => item.id === anchor?.id);
          index = anchorGroup ? appendIndex(rest, (item) => item.groupId === anchorGroup.id) : rest.length;
        } else {
          index = appendIndex(rest, (item) => (item.groupId ?? null) === parentId);
        }
        rest.splice(index, 0, moved);
        draft.subpaths = rest;
        return;
      }
      const group = draft.groups.find((item) => item.id === source.id);
      if (!group) return;
      const moved = group;
      moved.parentId = parentId;
      const rest = draft.groups.filter((item) => item.id !== source.id);
      let index: number;
      if (anchor?.kind === 'group') {
        const at = rest.findIndex((item) => item.id === anchor?.id);
        if (at < 0) return;
        index = drop.type === 'after' ? at + 1 : at;
      } else {
        // Groups always come first in a parent, so a group dropped next to a path joins it.
        index = appendIndex(rest, (item) => (item.parentId ?? null) === parentId);
      }
      rest.splice(index, 0, moved);
      draft.groups = rest;
    });

    set(
      source.kind === 'group'
        ? { selectedGroupIds: [source.id], selectedPathIds: [], selection: null }
        : { selectedPathIds: [source.id], selectedGroupIds: [], selection: null },
    );
  },
  setPathKind: (id, kind) => {
    const subpath = get().doc.subpaths.find((item) => item.id === id);
    if (!subpath || subpath.cloneOf) return;
    get().commit((draft) => {
      const target = draft.subpaths.find((item) => item.id === id);
      if (target) {
        target.kind = kind;
        if (kind === 'construction') delete target.colorId;
        else delete target.constructionMode;
      }
    });
  },
  setActiveColor: (colorId) => {
    get().mutate((draft) => {
      draft.tape.activeColorId = colorId;
      const ids = new Set(
        effectivePathIds(draft.groups, draft.subpaths, get().selectedGroupIds, get().selectedPathIds),
      );
      for (const subpath of draft.subpaths) {
        if (!ids.has(subpath.id) || subpath.kind === 'construction') continue;
        subpath.colorId = colorId;
      }
    });
  },
  setPaletteColor: (colorId, value) => {
    if (!isHexColor(value)) return;
    get().commit((draft) => {
      draft.tape.palette = paletteOf(draft).map((entry) =>
        entry.id === colorId ? { ...entry, value: value.toLowerCase() } : entry,
      );
    });
  },
  addPaletteColor: (value) => {
    const palette = paletteOf(get().doc);
    if (!isHexColor(value)) return null;
    // An equal colour already in the palette is reused instead of duplicated.
    const known = palette.find((item) => item.value === value.toLowerCase());
    if (known) return known.id;
    if (palette.length >= MAX_PALETTE_SIZE) return null;
    const entry = paletteEntry(value);
    get().commit((draft) => {
      draft.tape.palette = [...paletteOf(draft), entry];
    });
    return entry.id;
  },
  removePaletteColor: (colorId, replacementId) => {
    const palette = paletteOf(get().doc);
    if (palette.length <= 1) return false;
    if (!palette.some((entry) => entry.id === colorId)) return false;
    if (colorId === replacementId || !palette.some((entry) => entry.id === replacementId)) {
      return false;
    }
    get().commit((draft) => {
      draft.tape.palette = paletteOf(draft).filter((entry) => entry.id !== colorId);
      if (draft.tape.activeColorId === colorId) draft.tape.activeColorId = replacementId;
      for (const subpath of draft.subpaths) {
        if (subpath.colorId === colorId) subpath.colorId = replacementId;
      }
    });
    return true;
  },
  setCutEnabled: (value) => {
    get().commit((draft) => {
      draft.cut.enabled = value;
    });
  },
  setCutPrinter: (patch) => {
    get().commit((draft) => {
      draft.cut.printer = { ...draft.cut.printer, ...patch };
    });
  },
  setCutMinPiece: (value) => {
    get().commit((draft) => {
      draft.cut.minPiece = Math.max(0, Math.min(30, value));
    });
  },
  setCutGap: (value) => {
    get().commit((draft) => {
      draft.cut.gap = Math.max(0, Math.min(3, value));
    });
  },
  setCutFrameJoint: (patch) => {
    get().commit((draft) => {
      draft.cut.frame = { ...draft.cut.frame, ...patch };
    });
  },
  setWorkAreaScaleModel: (value) => {
    get().commit((draft) => {
      draft.workArea.scaleModel = value;
    });
  },
  setWorkAreaSize: ({ width, height }) => {
    const { doc } = get();
    const area = doc.workArea;
    const clamp = (value: number) => Math.max(10, Math.min(20000, value));
    let nextWidth = clamp(width ?? area.width);
    let nextHeight = clamp(height ?? area.height);
    if (area.lockAspect) {
      const ratio = area.width > 0 ? area.height / area.width : 0.75;
      if (width !== undefined) nextHeight = clamp(Math.round(nextWidth * ratio * 100) / 100);
      else nextWidth = clamp(Math.round((nextHeight / ratio) * 100) / 100);
    }
    const sx = area.scaleModel && area.width > 0 ? nextWidth / area.width : 1;
    const sy = area.scaleModel && area.height > 0 ? nextHeight / area.height : 1;
    const scaled = scaleDocumentPoints(doc, sx, sy);
    // The reference is fitted to the area, so it follows the area on its own; when the
    // user keeps it unscaled we compensate so the picture keeps its size in mm.
    const reference = doc.reference;
    const scaleReference = !!area.scaleModel || !!area.scaleReference;
    let referenceScale = reference.scale;
    if (reference.dataUrl && !scaleReference) {
      const before = fittedImageSize(
        reference.naturalWidth,
        reference.naturalHeight,
        area.width,
        area.height,
      );
      const after = fittedImageSize(
        reference.naturalWidth,
        reference.naturalHeight,
        nextWidth,
        nextHeight,
      );
      const factor = before.width > 0 ? after.width / before.width : 1;
      referenceScale = factor > 0 ? reference.scale / factor : reference.scale;
    }
    get().commit((draft) => {
      draft.workArea.width = nextWidth;
      draft.workArea.height = nextHeight;
      draft.subpaths = scaled.subpaths;
      draft.rulers = scaled.rulers;
      draft.cut.cuts = scaled.cut.cuts;
      draft.reference.scale = referenceScale;
    });
  },
  addRuler: (a, b) => {
    const id = makeId('ruler');
    get().commit((draft) => {
      draft.rulers.push({ id, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } });
    });
    return id;
  },
  setRulerPoint: (id, which, point, history = false) => {
    get().mutate((draft) => {
      const ruler = draft.rulers.find((item) => item.id === id);
      if (ruler) ruler[which] = { x: point.x, y: point.y };
    }, history);
  },
  setRulerPoints: (id, a, b, history = false) => {
    get().mutate((draft) => {
      const ruler = draft.rulers.find((item) => item.id === id);
      if (!ruler) return;
      ruler.a = { x: a.x, y: a.y };
      ruler.b = { x: b.x, y: b.y };
    }, history);
  },
  deleteRuler: (id) => {
    get().commit((draft) => {
      draft.rulers = draft.rulers.filter((item) => item.id !== id);
    });
  },
  calibrateRuler: (id, length) => {
    const { doc } = get();
    const ruler = doc.rulers.find((item) => item.id === id);
    if (!ruler || !(length > 0)) return;
    const current = Math.hypot(ruler.b.x - ruler.a.x, ruler.b.y - ruler.a.y);
    if (current < 1e-6) return;
    const factor = length / current;
    const scaled = scaleDocumentPoints(doc, factor, factor);
    get().commit((draft) => {
      draft.subpaths = scaled.subpaths;
      draft.rulers = scaled.rulers;
      draft.cut.cuts = scaled.cut.cuts;
      draft.workArea.width = Math.round(doc.workArea.width * factor * 100) / 100;
      draft.workArea.height = Math.round(doc.workArea.height * factor * 100) / 100;
    });
  },
  addCut: (a, b) => {
    const id = makeId('cut');
    get().commit((draft) => {
      draft.cut.cuts.push({
        id,
        a: { x: a.x, y: a.y },
        b: { x: b.x, y: b.y },
        seam: { ...draft.cut.seam },
      });
    });
    return id;
  },
  updateCut: (id, patch) => {
    get().commit((draft) => {
      const cut = draft.cut.cuts.find((item) => item.id === id);
      if (!cut) return;
      if (patch.a) cut.a = { x: patch.a.x, y: patch.a.y };
      if (patch.b) cut.b = { x: patch.b.x, y: patch.b.y };
    });
  },
  setCutFrameOffset: (id, value) => {
    get().commit((draft) => {
      const cut = draft.cut.cuts.find((item) => item.id === id);
      if (!cut) return;
      cut.frameOffset = value;
    });
  },
  setCutSeamDefault: (patch) => {
    get().commit((draft) => {
      draft.cut.seam = { ...draft.cut.seam, ...patch };
      for (const cut of draft.cut.cuts) {
        cut.seam = { ...cut.seam, ...patch };
        // A shape change applies to every seam; per-seam overrides are dropped.
        if (patch.kind !== undefined) cut.seams = undefined;
      }
    });
  },
  setCutSeam: (id, patch, seam = 0) => {
    get().commit((draft) => {
      const cut = draft.cut.cuts.find((item) => item.id === id);
      if (!cut) return;
      const seams = [...(cut.seams ?? [])];
      // Undefined means "follow the cut template" again, so the key is dropped.
      const next: CutSeamOverride = { ...(seams[seam] ?? {}) };
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete next[key as keyof CutSeamOverride];
        else (next as Record<string, unknown>)[key] = value;
      }
      seams[seam] = next;
      // No override left anywhere: drop the array so the cut follows the template.
      cut.seams = seams.some((item) => item && Object.keys(item).length > 0)
        ? seams
        : undefined;
    });
  },
  applyCutSeamToAll: (id, seam = 0) => {
    get().commit((draft) => {
      const cut = draft.cut.cuts.find((item) => item.id === id);
      if (!cut) return;
      cut.seam = seamAt(cut, seam);
      cut.seams = undefined;
    });
  },
  deleteCut: (id) => {
    get().commit((draft) => {
      draft.cut.cuts = draft.cut.cuts.filter((item) => item.id !== id);
    });
  },
  setCuts: (lines) => {
    get().commit((draft) => {
      draft.cut.cuts = lines.map((line) => ({
        id: makeId('cut'),
        a: { x: line.a.x, y: line.a.y },
        b: { x: line.b.x, y: line.b.y },
        seam: { ...draft.cut.seam },
      }));
    });
  },
  cloneSelection: () => {
    const { doc, selectedPathIds, selectedGroupIds } = get();
    const ids = effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds);
    const sources = doc.subpaths.filter((subpath) => ids.includes(subpath.id));
    if (!sources.length) return;
    const clones = sources.map((source) => {
      const rootId = source.cloneOf
        ? rootSourceId(doc.subpaths, source.id)
        : source.id;
      const root = doc.subpaths.find((item) => item.id === rootId) ?? source;
      const existing = doc.subpaths.filter((item) => item.cloneOf === root.id).length;
      const base = source.cloneOffset ?? { x: 0, y: 0 };
      const offset = source.cloneOf
        ? { x: base.x + MOVE_STEP, y: base.y + MOVE_STEP }
        : { x: MOVE_STEP + existing * 8, y: MOVE_STEP + existing * 8 };
      return nameClone(makeClone(root, offset, source.groupId ?? null));
    });
    get().commit((draft) => {
      draft.subpaths = [...draft.subpaths, ...clones];
    });
    set({
      selectedPathIds: clones.map((subpath) => subpath.id),
      selectedGroupIds: [],
      selection: null,
      activeSubpathId: clones[0]?.id ?? null,
    });
  },
  deleteSelection: () => {
    const { doc, selectedPathIds, selectedGroupIds, selection } = get();
    if (selection) {
      get().deleteNodeAt(selection.subpathId, selection.nodeIndex);
      return;
    }
    const selectedIds = effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds);
    const ids = cascadingCloneIds(doc.subpaths, selectedIds);
    if (!ids.length && !selectedGroupIds.length) return;
    const removedGroups = new Set<string>();
    for (const groupId of selectedGroupIds) {
      for (const id of descendantGroupIds(doc.groups, groupId)) removedGroups.add(id);
    }
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.filter((subpath) => !ids.includes(subpath.id));
      if (removedGroups.size) {
        draft.groups = draft.groups.filter((group) => !removedGroups.has(group.id));
        draft.subpaths = draft.subpaths.map((subpath) =>
          subpath.groupId && removedGroups.has(subpath.groupId)
            ? { ...subpath, groupId: null }
            : subpath,
        );
      }
    });
    set((state) => ({
      selectedPathIds: [],
      selectedGroupIds: [],
      selection: null,
      activeSubpathId:
        state.activeSubpathId && !ids.includes(state.activeSubpathId)
          ? (state.doc.subpaths.find((subpath) => !ids.includes(subpath.id))?.id ?? null)
          : state.activeSubpathId,
    }));
  },
  groupSelection: () => {
    const { doc, selectedPathIds, selectedGroupIds } = get();
    const topGroups = topLevelGroups(doc.groups, selectedGroupIds);
    const pathIds = selectedPathIds.filter((id) => !topGroups.some((groupId) =>
      descendantPathIds(doc.groups, doc.subpaths, groupId).includes(id),
    ));
    if (!topGroups.length && !pathIds.length) return;
    const id = makeId('group');
    const groupBase = i18n.t('path.defaultGroupName');
    let index = 1;
    while (doc.groups.some((group) => group.name === `${groupBase} ${index}`)) index += 1;
    const name = `${groupBase} ${index}`;
    get().commit((draft) => {
      draft.groups.push({ id, name, parentId: null });
      for (const group of draft.groups) {
        if (topGroups.includes(group.id)) group.parentId = id;
      }
      for (const subpath of draft.subpaths) {
        if (pathIds.includes(subpath.id)) subpath.groupId = id;
      }
    });
    const firstPath =
      pathIds[0] ??
      useProjectStore.getState().doc.subpaths.find((subpath) => subpath.groupId === id)?.id ??
      null;
    set({
      selectedGroupIds: [id],
      selectedPathIds: [],
      selection: null,
      activeSubpathId: firstPath,
    });
  },
  ungroupSelection: () => {
    const { doc, selectedGroupIds } = get();
    const groups = topLevelGroups(doc.groups, selectedGroupIds);
    if (!groups.length) return;
    get().commit((draft) => {
      for (const groupId of groups) {
        const group = draft.groups.find((item) => item.id === groupId);
        if (!group) continue;
        const parentId = group.parentId;
        for (const child of draft.groups) {
          if (child.parentId === groupId) child.parentId = parentId;
        }
        for (const subpath of draft.subpaths) {
          if (subpath.groupId === groupId) subpath.groupId = parentId;
        }
      }
      draft.groups = draft.groups.filter((group) => !groups.includes(group.id));
    });
    set({ selectedGroupIds: [], selectedPathIds: [], selection: null });
  },
  joinSelectedPaths: () => {
    const { doc, selectedPathIds, selectedGroupIds } = get();
    const ids = new Set(
      effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds),
    );
    const open = doc.subpaths.filter(
      (subpath) =>
        ids.has(subpath.id) &&
        !subpath.cloneOf &&
        !subpath.closed &&
        subpath.nodes.length >= 2,
    );
    if (open.length < 2) return false;
    const kind = open[0].kind === 'construction' ? 'construction' : 'strip';
    const sameKind = open.filter((subpath) => (subpath.kind ?? 'strip') === kind);
    if (sameKind.length < 2) return false;
    const joined = joinSubpaths(sameKind);
    if (!joined) return false;
    const chosen = new Set(sameKind.map((subpath) => subpath.id));
    const firstId = sameKind[0].id;
    get().commit((draft) => {
      draft.subpaths = draft.subpaths
        .filter((subpath) => subpath.id === firstId || !chosen.has(subpath.id))
        .map((subpath) => (subpath.id === firstId ? joined : subpath));
    });
    set({
      selectedPathIds: [firstId],
      selectedGroupIds: [],
      selection: null,
      activeSubpathId: firstId,
    });
    return true;
  },
  splitPathRuns: (id) => {
    const { doc } = get();
    const path = doc.subpaths.find((subpath) => subpath.id === id);
    if (!path || path.kind === 'construction') return false;
    // A clone is detached first and split on its own, so the source keeps its tape.
    const work = path.cloneOf ? detachCloneInDoc(doc, id) : doc;
    const target = work.subpaths.find((subpath) => subpath.id === id);
    if (!target) return false;
    const runs = computeTapeRuns(work).runs.filter((run) => run.pathIds.includes(id));
    if (runs.length < 2) return false;
    const created = runs
      .filter((run) => run.points.length >= 2)
      .map((run) => ({
        id: makeId('path'),
        closed: run.closed,
        seamOffset: run.seamOffset,
        groupId: target.groupId ?? null,
        colorId: target.colorId,
        kind: 'strip' as const,
        // Run geometry is already the tape centreline, outline routing included.
        routeMode: 'center' as const,
        nodes: run.points.map((point) => ({ x: point.x, y: point.y })),
      }));
    if (created.length < 2) return false;
    get().commit((draft) => {
      // Only the split path goes away; other clones still follow the source.
      const next: Subpath[] = [];
      for (const subpath of draft.subpaths) {
        if (subpath.id === id) {
          next.push(...created.map((item) => structuredClone(item)));
          continue;
        }
        next.push(subpath);
      }
      draft.subpaths = next;
    });
    set({
      selectedPathIds: created.map((item) => item.id),
      selectedGroupIds: [],
      selection: null,
      activeSubpathId: created[0]?.id ?? null,
    });
    return true;
  },
  detachClone: (id) => {
    const { doc } = get();
    const path = doc.subpaths.find((subpath) => subpath.id === id);
    if (!path?.cloneOf) return false;
    get().commit((draft) => {
      const index = draft.subpaths.findIndex((subpath) => subpath.id === id);
      if (index < 0) return;
      draft.subpaths[index] = structuredClone(
        detachCloneInDoc(doc, id).subpaths.find((subpath) => subpath.id === id),
      ) as Subpath;
    });
    set({
      selectedPathIds: [id],
      selectedGroupIds: [],
      selection: null,
      activeSubpathId: id,
    });
    return true;
  },
  addArc: (center, start, end, attachToId, requestedDirection) => {
    const radius = Math.hypot(start.x - center.x, start.y - center.y);
    if (radius < 1e-6) return null;
    const startAngle = angleOf(center, start);
    const endAngle = angleOf(center, end);
    const direction = requestedDirection ?? minorArcDirection(startAngle, endAngle);
    if (Math.abs(signedSweep(startAngle, endAngle, direction)) < 1e-6) return null;
    const nodes = arcNodesFromCenter({
      center: { ...center },
      radius,
      startAngle,
      endAngle,
      direction,
    });
    if (nodes.length < 2) return null;
    const startId = makeId('node');
    const endId = makeId('node');
    nodes[0].id = startId;
    nodes[nodes.length - 1].id = endId;

    const target = attachToId
      ? get().doc.subpaths.find((subpath) => subpath.id === attachToId && !subpath.closed)
      : undefined;
    const last = target?.nodes[target.nodes.length - 1];
    if (target && last && Math.hypot(last.x - start.x, last.y - start.y) < 0.01) {
      const attachId = last.id ?? startId;
      nodes[0].id = attachId;
      const arc: PathArc = {
        id: makeId('arc'),
        center: { ...center },
        startNodeId: attachId,
        endNodeId: endId,
        direction,
        radius,
      };
      const mergedLast = {
        ...last,
        id: attachId,
        out: nodes[0].out,
        smooth: true,
        kind: 'smooth' as const,
      };
      get().commit((draft) => {
        const subpath = draft.subpaths.find((item) => item.id === target.id);
        if (!subpath) return;
        subpath.nodes = [...subpath.nodes.slice(0, -1), mergedLast, ...nodes.slice(1)];
        subpath.arcs = [...(subpath.arcs ?? []), arc];
      });
      set({
        selectedPathIds: [target.id],
        selectedGroupIds: [],
        selection: null,
        activeSubpathId: target.id,
      });
      return target.id;
    }

    const id = makeId('path');
    const groupId =
      get().selectedGroupIds.length === 1 ? get().selectedGroupIds[0] : null;
    const arc: PathArc = {
      id: makeId('arc'),
      center: { ...center },
      startNodeId: startId,
      endNodeId: endId,
      direction,
      radius,
    };
    get().commit((draft) => {
      draft.subpaths.push({
        id,
        nodes,
        closed: false,
        seamOffset: 0,
        groupId,
        colorId: activeColorId(draft),
        arcs: [arc],
      });
    });
    set({ selectedPathIds: [id], selectedGroupIds: [], selection: null, activeSubpathId: id });
    return id;
  },
  detachArcs: (subpathId, history = true) => {
    const subpath = get().doc.subpaths.find((item) => item.id === subpathId);
    if (!subpath?.arcs?.length) return;
    get().mutate((draft) => {
      draft.subpaths = draft.subpaths.map((item) =>
        item.id === subpathId ? { ...item, arcs: undefined } : item,
      );
    }, history);
  },
  setArcRadius: (subpathId, arcId, radius, history = false) => {
    const subpath = get().doc.subpaths.find((item) => item.id === subpathId);
    const arc = subpath?.arcs?.find((item) => item.id === arcId);
    if (!subpath || !arc || radius <= 1e-6) return;
    const next = rebuildArc({ ...subpath, arcs: subpath.arcs?.map((item) =>
      item.id === arcId ? { ...item, radius } : item) }, { ...arc, radius });
    get().mutate((draft) => {
      draft.subpaths = draft.subpaths.map((item) => (item.id === subpathId ? next : item));
    }, history);
  },
  moveArcCenter: (subpathId, arcId, x, y, history = false) => {
    const subpath = get().doc.subpaths.find((item) => item.id === subpathId);
    const arc = subpath?.arcs?.find((item) => item.id === arcId);
    if (!subpath || !arc) return;
    const dx = x - arc.center.x;
    const dy = y - arc.center.y;
    if (!dx && !dy) return;
    const next = translateArc(subpath, arcId, dx, dy);
    get().mutate((draft) => {
      draft.subpaths = draft.subpaths.map((item) => (item.id === subpathId ? next : item));
    }, history);
  },
  moveSelectionBy: (dx, dy, history = true) => {
    if (!dx && !dy) return;
    const { doc, selectedPathIds, selectedGroupIds } = get();
    const ids = effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds);
    if (!ids.length) return;
    const moving = new Set(ids);
    get().mutate((draft) => {
      draft.subpaths = draft.subpaths.map((subpath) => {
        if (!moving.has(subpath.id)) return subpath;
        if (subpath.cloneOf) {
          const root = rootSourceId(doc.subpaths, subpath.id);
          if (root && moving.has(root)) return subpath;
          const offset = subpath.cloneOffset ?? { x: 0, y: 0 };
          return { ...subpath, cloneOffset: { x: offset.x + dx, y: offset.y + dy } };
        }
        return translateSubpath(subpath, dx, dy);
      });
    }, history);
  },
  setNodePosition: (id, index, x, y, history = false) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const nodeId = subpath.nodes[index]?.id;
    const next = setNodePosition(subpath, index, x, y);
    get().mutate((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    }, history);
    if (!nodeId) return;
    const state = get();
    if (state.selection?.subpathId !== id) return;
    const updated = state.doc.subpaths.find((sp) => sp.id === id);
    const newIndex = updated?.nodes.findIndex((node) => node.id === nodeId) ?? -1;
    if (newIndex >= 0 && newIndex !== state.selection.nodeIndex) {
      set({ selection: { subpathId: id, nodeIndex: newIndex } });
    }
  },
  setNodeHandle: (id, index, which, x, y) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const next = setNodeHandle(subpath, index, which, { x, y });
    get().mutate((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
  },
  setNodeCurve: (id, index, angle, tension) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const next = setNodeCurve(subpath, index, angle, tension);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
  },
  fitNodeTangent: (id, index) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const { angle, tension } = tangentCurve(subpath, index);
    const next = setNodeCurve(subpath, index, angle, tension);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
  },
  deleteNodeAt: (id, index) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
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
    if (!subpath || subpath.cloneOf) return;
    const result = insertNodeAtPoint(subpath, { x, y });
    if (!result) return;
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? result.subpath : sp));
    });
    set({ selection: { subpathId: id, nodeIndex: result.index } });
  },
  setNodeKind: (id, index, kind) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const next =
      kind === 'smooth'
        ? makeSmooth(subpath, index)
        : kind === 'fillet'
          ? makeFillet(subpath, index)
          : makeCorner(subpath, index);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
  },
  setNodeFillet: (id, index, radius, history = true) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const next = makeFillet(subpath, index, radius);
    get().mutate(
      (draft) => {
        draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
      },
      history,
    );
  },
  splitAtNode: (id, index) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const parts = splitSubpathAtNode(subpath, index);
    if (parts.length === 1 && parts[0] === subpath) return;
    const replacement = new Map(parts.map((part) => [part.id, part]));
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.flatMap((sp) => {
        if (sp.id !== id) return [sp];
        return parts.map((part) => (part.id === sp.id ? part : replacement.get(part.id) ?? part));
      });
    });
    const created = parts.filter((part) => part.id !== id);
    set({
      selection: null,
      activeSubpathId: created[0]?.id ?? parts[0]?.id ?? id,
      selectedPathIds: parts.map((part) => part.id),
      selectedGroupIds: [],
    });
  },
  toggleClosed: (id) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const next = setSubpathClosed(subpath, !subpath.closed);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
    set({ selection: null });
  },
  reverse: (id) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return;
    const next = reverseSubpath(subpath);
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((sp) => (sp.id === id ? next : sp));
    });
    set({ selection: null });
  },
  setSeamOffset: (id, value, history = true) => {
    if (get().doc.subpaths.find((sp) => sp.id === id)?.cloneOf) return;
    get().mutate((draft) => {
      const subpath = draft.subpaths.find((sp) => sp.id === id);
      if (subpath) subpath.seamOffset = value;
    }, history);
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
      selectedPathIds: [],
      selectedGroupIds: [],
    }));
  },
  fitPathsToWorkArea: () => {
    const { doc } = get();
    const next = fitSubpathsToArea(doc.subpaths, doc.workArea.width, doc.workArea.height);
    get().setSubpaths(next);
  },
  fitSelectionToWorkArea: () => {
    const { doc, selectedPathIds, selectedGroupIds } = get();
    const ids = new Set(
      effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds),
    );
    if (ids.size === 0) {
      get().fitPathsToWorkArea();
      return;
    }
    const chosen = doc.subpaths.filter((subpath) => ids.has(subpath.id));
    const fitted = fitSubpathsToArea(chosen, doc.workArea.width, doc.workArea.height);
    const byId = new Map(fitted.map((subpath) => [subpath.id, subpath]));
    get().commit((draft) => {
      draft.subpaths = draft.subpaths.map((subpath) => byId.get(subpath.id) ?? subpath);
    });
  },
  fitSubpathToPitch: (id, pitch) => {
    const subpath = get().doc.subpaths.find((sp) => sp.id === id);
    if (!subpath || subpath.cloneOf) return false;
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
    set({ doc: syncClones(next) });
    return true;
  },
}));

const MOVE_STEP = 10;

function offsetClone(
  subpath: Subpath,
  dx: number,
  dy: number,
  groupId: string | null,
): Subpath {
  const moved = translateSubpath(structuredClone(subpath), dx, dy);
  moved.id = makeId('path');
  moved.groupId = groupId;
  return moved;
}

/**
 * A fresh clone keeps no name of its own: its label is derived from the source, so
 * renaming the source renames every clone.
 */
function nameClone(clone: Subpath): Subpath {
  const named = { ...clone };
  delete named.name;
  return named;
}

function cloneGroupTree(
  doc: ProjectDoc,
  rootGroupId: string,
  dx: number,
  dy: number,
): { rootId: string; groups: PathGroup[]; subpaths: Subpath[] } {
  const groupIds = descendantGroupIds(doc.groups, rootGroupId);
  const idMap = new Map<string, string>();
  for (const id of groupIds) idMap.set(id, makeId('group'));
  const root = doc.groups.find((group) => group.id === rootGroupId);
  const groups: PathGroup[] = doc.groups
    .filter((group) => groupIds.has(group.id))
    .map((group) => ({
      id: idMap.get(group.id) as string,
      name: group.id === rootGroupId ? `${group.name} copy` : group.name,
      parentId:
        group.id === rootGroupId
          ? root?.parentId ?? null
          : group.parentId
            ? idMap.get(group.parentId) ?? null
            : null,
    }));
  const subpaths = doc.subpaths
    .filter((subpath) => subpath.groupId && groupIds.has(subpath.groupId))
    .map((subpath) =>
      offsetClone(subpath, dx, dy, idMap.get(subpath.groupId as string) ?? null),
    );
  return { rootId: idMap.get(rootGroupId) as string, groups, subpaths };
}

export { loadInitial };
