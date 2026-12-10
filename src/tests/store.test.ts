import { beforeEach, describe, expect, it } from 'vitest';
import { useProjectStore } from '../store/projectStore';
import { pathLabel } from '../path/clones';
import { createDefaultProject, normalizeProject } from '../lib/defaults';
import type { ProjectDoc, Subpath } from '../types/project';
import { effectivePathColor, inheritedPathColor, paletteOf } from '../path/colors';
import { usePlanStore } from '../store/planStore';
import { docRevision, seedRevision } from '../geometry/plan';
import { computeTapeRuns } from '../geometry/runs';

const path = (id: string, x: number, y: number): Subpath => ({
  id,
  closed: false,
  seamOffset: 0,
  groupId: null,
  nodes: [
    { x, y },
    { x: x + 20, y },
  ],
});

function seed(): ProjectDoc {
  const base = createDefaultProject();
  return {
    ...base,
    groups: [],
    subpaths: [path('p1', 0, 0), path('p2', 0, 30), path('p3', 0, 60)],
  };
}

beforeEach(() => {
  useProjectStore.getState().replaceDoc(seed());
});

describe('project snapping settings', () => {
  it('defaults snapping off and preserves saved settings through normalization', () => {
    const defaults = createDefaultProject();
    expect(defaults.snapping).toEqual({ grid: false, magnet: false });

    const enabled = { ...defaults, snapping: { grid: true, magnet: true } };
    expect(normalizeProject(JSON.parse(JSON.stringify(enabled))).snapping).toEqual({
      grid: true,
      magnet: true,
    });
    expect(normalizeProject({ ...defaults, snapping: undefined }).snapping).toEqual({
      grid: false,
      magnet: false,
    });
  });

  it('updates snapping in the project document without adding undo history', () => {
    const store = useProjectStore.getState();
    const historyLength = store.past.length;
    store.setSnapping({ grid: true });

    expect(useProjectStore.getState().doc.snapping).toEqual({ grid: true, magnet: false });
    expect(useProjectStore.getState().past).toHaveLength(historyLength);
  });
});

describe('undo and redo selection', () => {
  it('keeps the edited node selected after undo', () => {
    const store = useProjectStore.getState();
    store.selectNode('p1', 1);
    useProjectStore.getState().setNodePosition('p1', 1, 30, 5, true);

    useProjectStore.getState().undo();

    const state = useProjectStore.getState();
    expect(state.doc.subpaths.find((item) => item.id === 'p1')?.nodes[1].x).toBe(20);
    expect(state.selection).toEqual({ subpathId: 'p1', nodeIndex: 1 });
    expect(state.selectedPathIds).toEqual(['p1']);
  });

  it('drops a selection whose path disappears after undo', () => {
    const store = useProjectStore.getState();
    store.selectPath('p2');
    useProjectStore.getState().deleteSelection();
    expect(useProjectStore.getState().doc.subpaths.some((item) => item.id === 'p2')).toBe(false);

    useProjectStore.getState().undo();

    const state = useProjectStore.getState();
    expect(state.doc.subpaths.some((item) => item.id === 'p2')).toBe(true);
    expect(state.selectedPathIds).toEqual([]);
  });
});

describe('splitting a path into tape runs', () => {
  const crossingDoc = (): ProjectDoc => {
    const base = createDefaultProject();
    return {
      ...base,
      groups: [],
      subpaths: [
        { id: 'top', closed: false, seamOffset: 0, nodes: [{ x: -50, y: 0 }, { x: 50, y: 0 }] },
        {
          id: 'bottom',
          closed: false,
          seamOffset: 0,
          colorId: 'color-2',
          nodes: [{ x: 0, y: -50 }, { x: 0, y: 50 }],
        },
      ],
    };
  };

  it('replaces the path with one path per tape segment', () => {
    useProjectStore.getState().replaceDoc(crossingDoc());
    const before = useProjectStore.getState().doc.subpaths.find((item) => item.id === 'bottom');
    expect(useProjectStore.getState().splitPathRuns('bottom')).toBe(true);

    const state = useProjectStore.getState();
    expect(state.doc.subpaths.some((item) => item.id === 'bottom')).toBe(false);
    const created = state.doc.subpaths.filter((item) => item.id !== 'top');
    expect(created.length).toBeGreaterThanOrEqual(2);
    expect(created.every((item) => item.nodes.length >= 2)).toBe(true);
    expect(created.every((item) => item.routeMode === 'center')).toBe(true);
    expect(created.every((item) => item.colorId === before?.colorId)).toBe(true);
    // The new paths become the selection.
    expect(state.selectedPathIds).toEqual(created.map((item) => item.id));
    // The tape now comes from separate paths, so the total run count is unchanged.
    expect(computeTapeRuns(state.doc).runs.filter((run) => run.pathIds.includes('bottom'))).toHaveLength(0);
  });

  it('does nothing for a path that lays a single tape segment', () => {
    useProjectStore.getState().replaceDoc(crossingDoc());
    expect(useProjectStore.getState().splitPathRuns('top')).toBe(false);
    expect(useProjectStore.getState().doc.subpaths).toHaveLength(2);
  });

  it('detaches a clone and splits that, leaving the source alone', () => {
    const base = createDefaultProject();
    useProjectStore.getState().replaceDoc({
      ...base,
      subpaths: [
        // The upper tape crosses both the source and the clone.
        { id: 'top', closed: false, seamOffset: 0, nodes: [{ x: -50, y: 0 }, { x: 80, y: 0 }] },
        {
          id: 'bottom',
          closed: false,
          seamOffset: 0,
          colorId: 'color-2',
          nodes: [{ x: 0, y: -50 }, { x: 0, y: 50 }],
        },
        {
          id: 'mirror',
          closed: false,
          seamOffset: 0,
          cloneOf: 'bottom',
          cloneOffset: { x: 60, y: 0 },
          nodes: [{ x: 60, y: -50 }, { x: 60, y: 50 }],
        },
      ],
    });
    expect(useProjectStore.getState().splitPathRuns('mirror')).toBe(true);

    const state = useProjectStore.getState();
    // The source keeps its tape and the clone is gone, replaced by its own runs.
    expect(state.doc.subpaths.some((item) => item.id === 'bottom')).toBe(true);
    expect(state.doc.subpaths.some((item) => item.id === 'mirror')).toBe(false);
    const pieces = state.doc.subpaths.filter((item) => item.cloneOf);
    expect(pieces).toHaveLength(0);
    expect(state.selectedPathIds.length).toBeGreaterThanOrEqual(2);
  });
});

describe('actions on a clone work through its source', () => {
  const cloneDoc = (): ProjectDoc => {
    const base = createDefaultProject();
    return {
      ...base,
      groups: [],
      subpaths: [
        { id: 'p1', closed: false, seamOffset: 0, nodes: [{ x: 0, y: 0 }, { x: 40, y: 0 }] },
        {
          id: 'c1',
          closed: false,
          seamOffset: 0,
          cloneOf: 'p1',
          cloneOffset: { x: 0, y: 60 },
          nodes: [{ x: 0, y: 60 }, { x: 40, y: 60 }],
        },
      ],
    };
  };

  it('duplicates the source as a free path next to the clone', () => {
    useProjectStore.getState().replaceDoc(cloneDoc());
    useProjectStore.getState().duplicateSourceOf('c1');

    const state = useProjectStore.getState();
    const copy = state.doc.subpaths.find((item) => item.id === state.selectedPathIds[0]);
    expect(copy).toBeDefined();
    expect(copy?.cloneOf).toBeUndefined();
    // The copy sits at the clone plus the usual duplicate offset.
    expect(copy?.nodes[0]).toEqual({ x: 10, y: 50 });
    // The source and the clone itself are untouched.
    expect(state.doc.subpaths.some((item) => item.id === 'p1')).toBe(true);
    expect(state.doc.subpaths.some((item) => item.id === 'c1')).toBe(true);
  });

  it('ignores a path that is not a clone', () => {
    useProjectStore.getState().replaceDoc(cloneDoc());
    useProjectStore.getState().duplicateSourceOf('p1');
    expect(useProjectStore.getState().doc.subpaths).toHaveLength(2);
  });

  it('detaches a clone into a standalone path with the colour it showed', () => {
    useProjectStore.getState().replaceDoc({
      ...cloneDoc(),
      subpaths: [
        { id: 'p1', closed: false, seamOffset: 0, colorId: 'color-3', nodes: [{ x: 0, y: 0 }, { x: 40, y: 0 }] },
        {
          id: 'c1',
          closed: false,
          seamOffset: 0,
          cloneOf: 'p1',
          cloneOffset: { x: 0, y: 60 },
          nodes: [{ x: 0, y: 60 }, { x: 40, y: 60 }],
        },
      ],
    });
    expect(useProjectStore.getState().detachClone('c1')).toBe(true);

    const state = useProjectStore.getState();
    const detached = state.doc.subpaths.find((item) => item.id === 'c1');
    expect(detached?.cloneOf).toBeUndefined();
    expect(detached?.cloneOffset).toBeUndefined();
    expect(detached?.colorId).toBe('color-3');
    expect(detached?.nodes[0]).toEqual({ x: 0, y: 60 });
    // The former source is untouched.
    expect(state.doc.subpaths.some((item) => item.id === 'p1')).toBe(true);
    // One undo brings the link back.
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().doc.subpaths.find((item) => item.id === 'c1')?.cloneOf).toBe('p1');
  });

  it('ignores a path that is not a clone when detaching', () => {
    useProjectStore.getState().replaceDoc(cloneDoc());
    expect(useProjectStore.getState().detachClone('p1')).toBe(false);
  });

  it('clones the source again when a clone is cloned', () => {
    useProjectStore.getState().replaceDoc(cloneDoc());
    useProjectStore.getState().selectPath('c1');
    useProjectStore.getState().cloneSelection();

    const clones = useProjectStore
      .getState()
      .doc.subpaths.filter((item) => item.cloneOf === 'p1');
    expect(clones).toHaveLength(2);
  });
});

describe('selection and grouping', () => {
  it('groups selected paths and nests groups', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1', 'p2']);
    store.groupSelection();
    let state = useProjectStore.getState();
    expect(state.doc.groups).toHaveLength(1);
    const outer = state.doc.groups[0].id;
    expect(state.doc.subpaths.find((item) => item.id === 'p1')?.groupId).toBe(outer);
    expect(state.selectedGroupIds).toEqual([outer]);

    useProjectStore.getState().selectGroup(outer);
    useProjectStore.getState().groupSelection();
    state = useProjectStore.getState();
    expect(state.doc.groups).toHaveLength(2);
    const parent = state.doc.groups.find((item) => item.id !== outer);
    expect(state.doc.groups.find((item) => item.id === outer)?.parentId).toBe(parent?.id);
  });

  it('reorders paths and moves them between groups by drag and drop', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1']);
    store.groupSelection();
    const groupId = useProjectStore.getState().doc.groups[0].id;

    // p2 and p3 stay at the root: drop p3 before p2.
    store.moveTreeNode({ kind: 'path', id: 'p3' }, { type: 'before', kind: 'path', id: 'p2' });
    let state = useProjectStore.getState();
    expect(state.doc.subpaths.map((item) => item.id)).toEqual(['p1', 'p3', 'p2']);

    // p2 joins the group and lands right after the group's last path (p1).
    state.moveTreeNode({ kind: 'path', id: 'p2' }, { type: 'into', groupId });
    state = useProjectStore.getState();
    expect(state.doc.subpaths.find((item) => item.id === 'p2')?.groupId).toBe(groupId);
    expect(state.doc.subpaths.map((item) => item.id)).toEqual(['p1', 'p2', 'p3']);

    // Dragging it out to the root drops the membership.
    state.moveTreeNode({ kind: 'path', id: 'p2' }, { type: 'into', groupId: null });
    state = useProjectStore.getState();
    expect(state.doc.subpaths.find((item) => item.id === 'p2')?.groupId).toBeNull();
    expect(state.selectedPathIds).toEqual(['p2']);
  });

  it('nests groups by drag and drop but never into their own descendants', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1']);
    store.groupSelection();
    const outer = useProjectStore.getState().doc.groups[0].id;
    store.selectPaths(['p2']);
    store.groupSelection();
    const inner = useProjectStore.getState().doc.groups.find((item) => item.id !== outer)!.id;

    // inner goes into outer; the reverse would create a cycle and is ignored.
    store.moveTreeNode({ kind: 'group', id: inner }, { type: 'into', groupId: outer });
    let state = useProjectStore.getState();
    expect(state.doc.groups.find((item) => item.id === inner)?.parentId).toBe(outer);
    expect(state.selectedGroupIds).toEqual([inner]);

    state.moveTreeNode({ kind: 'group', id: outer }, { type: 'into', groupId: inner });
    state = useProjectStore.getState();
    expect(state.doc.groups.find((item) => item.id === outer)?.parentId).toBeNull();

    // Drops onto itself do nothing.
    state.moveTreeNode({ kind: 'group', id: outer }, { type: 'into', groupId: outer });
    expect(useProjectStore.getState().doc.groups.find((item) => item.id === outer)?.parentId).toBeNull();

    // Sibling order follows the drop position.
    state.moveTreeNode({ kind: 'group', id: inner }, { type: 'before', kind: 'group', id: outer });
    state = useProjectStore.getState();
    expect(state.doc.groups.map((item) => item.id)).toEqual([inner, outer]);
    expect(state.doc.groups.find((item) => item.id === inner)?.parentId).toBeNull();
  });

  it('ungroups and returns paths to the parent', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1']);
    store.groupSelection();
    const groupId = useProjectStore.getState().doc.groups[0].id;
    store.selectGroup(groupId);
    store.ungroupSelection();
    const state = useProjectStore.getState();
    expect(state.doc.groups).toHaveLength(0);
    expect(state.doc.subpaths.find((item) => item.id === 'p1')?.groupId).toBeNull();
  });

  it('creates a linked clone that follows the source and can only be moved', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1']);
    store.cloneSelection();
    let state = useProjectStore.getState();
    expect(state.doc.subpaths).toHaveLength(4);
    const clone = state.doc.subpaths[3];
    expect(clone.cloneOf).toBe('p1');
    expect(clone.nodes[0].x).toBeCloseTo(10, 6);

    state.selectPaths(['p1']);
    state.moveSelectionBy(5, 0);
    state = useProjectStore.getState();
    let source = state.doc.subpaths.find((item) => item.id === 'p1');
    let target = state.doc.subpaths.find((item) => item.id === clone.id);
    expect(target?.nodes[0].x).toBeCloseTo((source?.nodes[0].x ?? 0) + 10, 6);

    state.selectPaths([clone.id]);
    state.moveSelectionBy(10, 0);
    state = useProjectStore.getState();
    source = state.doc.subpaths.find((item) => item.id === 'p1');
    target = state.doc.subpaths.find((item) => item.id === clone.id);
    expect(source?.nodes[0].x).toBeCloseTo(5, 6);
    expect(target?.nodes[0].x).toBeCloseTo((source?.nodes[0].x ?? 0) + 20, 6);

    const before = target?.nodes[0].x ?? 0;
    state.setNodePosition(clone.id, 0, 999, 999);
    const after = useProjectStore
      .getState()
      .doc.subpaths.find((item) => item.id === clone.id)?.nodes[0].x;
    expect(after).toBeCloseTo(before, 6);
  });

  it('derives clone labels from the source instead of storing them', () => {
    const store = useProjectStore.getState();
    store.renamePath('p1', 'Heart');
    store.selectPaths(['p1']);
    store.cloneSelection();
    store.selectPaths(['p1']);
    store.cloneSelection();
    const clones = useProjectStore
      .getState()
      .doc.subpaths.filter((item) => item.cloneOf === 'p1');
    expect(clones.map((item) => item.name)).toEqual([undefined, undefined]);
    expect(clones.map((item) => pathLabel(useProjectStore.getState().doc.subpaths, item, 'Path')))
      .toEqual(['Heart.1', 'Heart.2']);

    // Renaming the source renames the clones.
    store.renamePath('p1', 'Body');
    const renamed = useProjectStore
      .getState()
      .doc.subpaths.filter((item) => item.cloneOf === 'p1');
    expect(renamed.map((item) => pathLabel(useProjectStore.getState().doc.subpaths, item, 'Path')))
      .toEqual(['Body.1', 'Body.2']);
  });

  it('sets the project routing mode and per-path overrides', () => {
    const store = useProjectStore.getState();
    expect(useProjectStore.getState().doc.tape.routeMode).toBe('center');

    store.setTapeRouteMode('outline');
    store.setTapeOutlineSize(12);
    let state = useProjectStore.getState();
    expect(state.doc.tape.routeMode).toBe('outline');
    expect(state.doc.tape.outlineSize).toBe(12);

    // A path can go back to the centre, and the override is droppable.
    state.setPathRouteMode('p1', 'center');
    state.setPathOutlineSize('p1', 6);
    state = useProjectStore.getState();
    expect(state.doc.subpaths.find((item) => item.id === 'p1')?.routeMode).toBe('center');
    expect(state.doc.subpaths.find((item) => item.id === 'p1')?.outlineSize).toBe(6);
    state.setPathRouteMode('p1', null);
    state.setPathOutlineSize('p1', null);
    state = useProjectStore.getState();
    expect(state.doc.subpaths.find((item) => item.id === 'p1')?.routeMode).toBeUndefined();
    expect(state.doc.subpaths.find((item) => item.id === 'p1')?.outlineSize).toBeUndefined();

    // Clones follow their source instead of keeping their own mode.
    state.setPathRouteMode('p1', 'outline');
    state.selectPaths(['p1']);
    useProjectStore.getState().cloneSelection();
    const clone = useProjectStore
      .getState()
      .doc.subpaths.find((item) => item.cloneOf === 'p1');
    expect(clone?.routeMode).toBe('outline');
  });

  it('defaults routing fields of older projects to the centre mode', () => {
    const legacy = createDefaultProject() as unknown as Record<string, unknown>;
    const tape = { ...(legacy.tape as Record<string, unknown>) };
    delete tape.routeMode;
    delete tape.outlineSize;
    const normalized = normalizeProject({ ...legacy, tape });
    expect(normalized.tape.routeMode).toBe('center');
    expect(normalized.tape.outlineSize).toBe(10);
    expect(normalized.subpaths.every((subpath) => subpath.routeMode == null)).toBe(true);
  });

  it('drops generated clone names so the label follows the source', () => {
    const project = createDefaultProject();
    project.subpaths = [
      { ...project.subpaths[0], id: 'p1', name: undefined },
      { ...project.subpaths[0], id: 'c1', name: 'Путь 1.1', cloneOf: 'p1' },
      { ...project.subpaths[0], id: 'c2', name: 'Left arrow', cloneOf: 'p1' },
    ];
    const doc = normalizeProject(project);
    expect(doc.subpaths.find((item) => item.id === 'c1')?.name).toBeUndefined();
    // A name the user typed is kept.
    expect(doc.subpaths.find((item) => item.id === 'c2')?.name).toBe('Left arrow');
  });

  it('renames a group without touching its paths', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1', 'p2']);
    store.groupSelection();
    const groupId = useProjectStore.getState().doc.groups[0].id;
    store.renameGroup(groupId, '  Sign body  ');
    const state = useProjectStore.getState();
    expect(state.doc.groups.find((group) => group.id === groupId)?.name).toBe('Sign body');
    expect(state.doc.subpaths.find((item) => item.id === 'p1')?.name).toBeUndefined();
  });

  it('deletes linked clones together with their source', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1']);
    store.cloneSelection();
    const cloneId = useProjectStore.getState().doc.subpaths[3].id;
    useProjectStore.getState().selectPaths(['p1']);
    useProjectStore.getState().deleteSelection();
    const doc = useProjectStore.getState().doc;
    expect(doc.subpaths.some((item) => item.id === cloneId)).toBe(false);
  });

  it('duplicates a whole group with its paths', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1', 'p2']);
    store.groupSelection();
    const groupId = useProjectStore.getState().doc.groups[0].id;
    store.selectGroup(groupId);
    store.duplicateSelection();
    const state = useProjectStore.getState();
    expect(state.doc.groups).toHaveLength(2);
    expect(state.doc.subpaths).toHaveLength(5);
    const clone = state.doc.groups.find((item) => item.id !== groupId);
    expect(state.doc.subpaths.filter((item) => item.groupId === clone?.id)).toHaveLength(2);
  });

  it('deletes groups with their paths', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1', 'p2']);
    store.groupSelection();
    const groupId = useProjectStore.getState().doc.groups[0].id;
    store.selectGroup(groupId);
    store.deleteSelection();
    const state = useProjectStore.getState();
    expect(state.doc.groups).toHaveLength(0);
    expect(state.doc.subpaths.map((item) => item.id)).toEqual(['p3']);
  });

  it('moves the current selection', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1']);
    store.moveSelectionBy(5, -5);
    const moved = useProjectStore.getState().doc.subpaths.find((item) => item.id === 'p1');
    expect(moved?.nodes[0].x).toBeCloseTo(5, 6);
    expect(moved?.nodes[0].y).toBeCloseTo(-5, 6);
    expect(useProjectStore.getState().past.length).toBeGreaterThan(0);
  });

  it('creates an arc by center, start and end and keeps it editable', () => {
    const store = useProjectStore.getState();
    const pathId = store.addArc({ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 0, y: 50 }, null);
    expect(pathId).not.toBeNull();
    let doc = useProjectStore.getState().doc;
    const path = doc.subpaths.find((item) => item.id === pathId);
    expect(path?.arcs).toHaveLength(1);
    expect(path?.nodes[0].id).toBe(path?.arcs?.[0].startNodeId);
    const endIndex = (path?.nodes.length ?? 1) - 1;
    expect(path?.nodes[endIndex].x).toBeCloseTo(0, 3);
    expect(path?.nodes[endIndex].y).toBeCloseTo(50, 3);

    useProjectStore.getState().selectNode(pathId as string, endIndex);
    useProjectStore.getState().setNodePosition(pathId as string, endIndex, 30, 40);
    doc = useProjectStore.getState().doc;
    const updated = doc.subpaths.find((item) => item.id === pathId);
    expect(updated?.arcs).toHaveLength(1);
    const end = updated?.nodes[updated.nodes.length - 1];
    expect(Math.hypot(end?.x ?? 0, end?.y ?? 0)).toBeCloseTo(50, 2);
    expect(useProjectStore.getState().selection?.nodeIndex).toBe(
      (updated?.nodes.length ?? 1) - 1,
    );
  });

  it('joins selected open paths by their nearest ends', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1', 'p2']);
    const ok = store.joinSelectedPaths();
    expect(ok).toBe(true);
    const doc = useProjectStore.getState().doc;
    expect(doc.subpaths).toHaveLength(2);
    const joined = doc.subpaths.find((item) => item.id === 'p1');
    expect(joined?.nodes.map((node) => [node.x, node.y])).toEqual([
      [0, 0],
      [20, 0],
      [20, 30],
      [0, 30],
    ]);
    expect(useProjectStore.getState().selectedPathIds).toEqual(['p1']);
  });

  it('stores a palette reference per path; construction paths lose theirs', () => {
    const store = useProjectStore.getState();
    const entry = paletteOf(useProjectStore.getState().doc)[1].id;
    store.setPathColor('p1', entry);
    expect(useProjectStore.getState().doc.subpaths[0].colorId).toBe(entry);
    store.setPathColor('p1', null);
    expect(useProjectStore.getState().doc.subpaths[0].colorId).toBeUndefined();
    store.setPathColor('p1', entry);
    store.setPathKind('p1', 'construction');
    expect(useProjectStore.getState().doc.subpaths[0].kind).toBe('construction');
    expect(useProjectStore.getState().doc.subpaths[0].colorId).toBeUndefined();
    store.setPathColor('p1', entry);
    expect(useProjectStore.getState().doc.subpaths[0].colorId).toBeUndefined();
    store.setPathKind('p1', 'strip');
    expect(useProjectStore.getState().doc.subpaths[0].kind).toBe('strip');
  });

  it('sets the construction modifier and drops it when the path becomes a strip', () => {
    const store = useProjectStore.getState();
    store.setPathKind('p1', 'construction');
    // The default band mode is stored as "no override".
    expect(useProjectStore.getState().doc.subpaths[0].constructionMode).toBeUndefined();

    store.setPathsConstructionMode(['p1', 'p2'], 'fill');
    expect(useProjectStore.getState().doc.subpaths[0].constructionMode).toBe('fill');
    // A strip path in the same call is left alone.
    expect(useProjectStore.getState().doc.subpaths[1].constructionMode).toBeUndefined();

    useProjectStore.getState().setPathsConstructionMode(['p1'], 'none');
    expect(useProjectStore.getState().doc.subpaths[0].constructionMode).toBe('none');

    useProjectStore.getState().setPathsConstructionMode(['p1'], 'base');
    expect(useProjectStore.getState().doc.subpaths[0].constructionMode).toBeUndefined();

    useProjectStore.getState().setPathsConstructionMode(['p1'], 'fill');
    useProjectStore.getState().setPathKind('p1', 'strip');
    expect(useProjectStore.getState().doc.subpaths[0].constructionMode).toBeUndefined();
  });

  it('normalizes the construction modifier of older and foreign projects', () => {
    const base = createDefaultProject();
    const path = { ...base.subpaths[0], id: 'c1', kind: 'construction' as const };
    const fill = normalizeProject({
      ...base,
      subpaths: [{ ...path, constructionMode: 'fill' }],
    });
    expect(fill.subpaths[0].constructionMode).toBe('fill');
    const unknown = normalizeProject({
      ...base,
      subpaths: [{ ...path, constructionMode: 'bogus' }],
    });
    expect(unknown.subpaths[0].constructionMode).toBeUndefined();
    const strip = normalizeProject({
      ...base,
      subpaths: [{ ...path, kind: 'strip' as const, constructionMode: 'none' }],
    });
    expect(strip.subpaths[0].constructionMode).toBeUndefined();
  });

  it('keeps paths on a palette entry when the entry is recoloured', () => {
    const store = useProjectStore.getState();
    const entry = paletteOf(useProjectStore.getState().doc)[0].id;
    store.setPathColor('p1', entry);
    store.setPaletteColor(entry, '#123456');
    const doc = useProjectStore.getState().doc;
    expect(paletteOf(doc)[0].value).toBe('#123456');
    expect(effectivePathColor(doc, doc.subpaths[0])).toBe('#123456');
  });

  it('appends palette entries and refuses to drop the last one', () => {
    const store = useProjectStore.getState();
    const added = store.addPaletteColor('#abcdef');
    expect(added).toBeTruthy();
    expect(paletteOf(useProjectStore.getState().doc)).toHaveLength(7);

    // Removing an entry moves its paths to the replacement.
    store.setPathColor('p1', added as string);
    const fallback = paletteOf(useProjectStore.getState().doc)[0].id;
    expect(store.removePaletteColor(added as string, fallback)).toBe(true);
    const after = useProjectStore.getState().doc;
    expect(paletteOf(after)).toHaveLength(6);
    expect(after.subpaths[0].colorId).toBe(fallback);

    for (const entry of paletteOf(after).slice(1)) {
      useProjectStore.getState().removePaletteColor(entry.id, fallback);
    }
    const last = paletteOf(useProjectStore.getState().doc);
    expect(last).toHaveLength(1);
    expect(useProjectStore.getState().removePaletteColor(last[0].id, fallback)).toBe(false);
    expect(paletteOf(useProjectStore.getState().doc)).toHaveLength(1);
  });

  it('inherits a clone colour from its source and allows an override', () => {
    const store = useProjectStore.getState();
    const [first, second] = paletteOf(useProjectStore.getState().doc);
    store.setPathColor('p1', first.id);
    store.selectPath('p1');
    store.cloneSelection();
    const state = useProjectStore.getState();
    const clone = state.doc.subpaths.find((subpath) => subpath.cloneOf === 'p1');
    expect(clone).toBeDefined();
    if (!clone) return;
    expect(inheritedPathColor(state.doc, clone)).toBe(first.value);
    expect(effectivePathColor(state.doc, clone)).toBe(first.value);
    store.setPathColor(clone.id, second.id);
    const overridden = useProjectStore
      .getState()
      .doc.subpaths.find((subpath) => subpath.id === clone.id);
    expect(overridden?.colorId).toBe(second.id);
    expect(effectivePathColor(useProjectStore.getState().doc, overridden ?? clone)).toBe(
      second.value,
    );
    store.setPathColor(clone.id, null);
    const reset = useProjectStore
      .getState()
      .doc.subpaths.find((subpath) => subpath.id === clone.id);
    expect(reset?.colorId).toBeUndefined();
    expect(effectivePathColor(useProjectStore.getState().doc, reset ?? clone)).toBe(first.value);
  });

  it('clears clone colours when the source becomes construction', () => {
    const store = useProjectStore.getState();
    const [first, second] = paletteOf(useProjectStore.getState().doc);
    store.setPathColor('p1', first.id);
    store.selectPath('p1');
    store.cloneSelection();
    const clone = useProjectStore
      .getState()
      .doc.subpaths.find((subpath) => subpath.cloneOf === 'p1');
    expect(clone).toBeDefined();
    if (!clone) return;
    store.setPathColor(clone.id, second.id);
    store.setPathKind('p1', 'construction');
    const state = useProjectStore.getState();
    const source = state.doc.subpaths.find((subpath) => subpath.id === 'p1');
    const updated = state.doc.subpaths.find((subpath) => subpath.id === clone.id);
    expect(source?.kind).toBe('construction');
    expect(source?.colorId).toBeUndefined();
    expect(updated?.kind).toBe('construction');
    expect(updated?.colorId).toBeUndefined();
  });

  it('turns a legacy frame bridge into the back-wall joint', () => {
    const legacy = JSON.parse(JSON.stringify(createDefaultProject())) as Record<string, unknown>;
    const cut = legacy.cut as Record<string, unknown>;
    delete cut.frame;
    cut.joint = { kind: 'frame-bridge', bridgeLength: 60 };
    cut.cuts = [
      {
        id: 'legacy-cut',
        a: { x: 0, y: -100 },
        b: { x: 0, y: 100 },
        joint: { kind: 'frame-bridge', bridgeLength: 60 },
        seam: { ...(cut.seam as Record<string, unknown>) },
      },
    ];
    const doc = normalizeProject(legacy);
    expect(doc.cut.frame.enabled).toBe(true);
    // The segment length of the old joint is twice the offset.
    expect(doc.cut.frame.offset).toBe(30);
    expect(doc.cut.cuts[0].frameOffset).toBe(30);
    expect((doc.cut.cuts[0] as unknown as Record<string, unknown>).joint).toBeUndefined();
  });

  it('turns a legacy glue-plate cut into a plain wall cut', () => {
    const legacy = JSON.parse(JSON.stringify(createDefaultProject())) as Record<string, unknown>;
    const cut = legacy.cut as Record<string, unknown>;
    delete cut.frame;
    cut.joint = { kind: 'plate-glue' };
    const doc = normalizeProject(legacy);
    expect(doc.cut.frame.enabled).toBe(false);
  });

  it('fills the tape contour by default and keeps an explicit choice', () => {
    expect(createDefaultProject().base.fillTapeContour).toBe(true);
    const legacy = JSON.parse(JSON.stringify(createDefaultProject())) as Record<string, unknown>;
    delete (legacy.base as Record<string, unknown>).fillTapeContour;
    expect(normalizeProject(legacy).base.fillTapeContour).toBe(true);
    const explicit = JSON.parse(JSON.stringify(createDefaultProject())) as ProjectDoc;
    explicit.base.fillTapeContour = false;
    expect(normalizeProject(explicit).base.fillTapeContour).toBe(false);
  });

  it('keeps document revisions ahead of the plan that is already shown', () => {
    usePlanStore.getState().setPlan({
      revision: 500,
      baseFaces: [],
      channelFaces: [],
      holes: [],
      cut: null,
      frameRing: [],
      checks: [],
      runs: [],
      pathStats: {},
    });
    seedRevision(500);
    const doc = createDefaultProject();
    expect(docRevision(doc)).toBeGreaterThan(500);
    usePlanStore.getState().setPlan({
      revision: 0,
      baseFaces: [],
      channelFaces: [],
      holes: [],
      cut: null,
      frameRing: [],
      checks: [],
      runs: [],
      pathStats: {},
    });
  });

  it('defaults new cuts to the dovetail while keeping existing seams', () => {
    const legacy = JSON.parse(JSON.stringify(createDefaultProject())) as ProjectDoc;
    legacy.cut.seam.kind = 'butt';
    legacy.cut.cuts = [
      {
        id: 'legacy-cut',
        a: { x: 0, y: -100 },
        b: { x: 0, y: 100 },
        seam: { ...legacy.cut.seam },
      },
    ];
    const doc = normalizeProject(legacy);
    expect(doc.cut.seam.kind).toBe('dovetail');
    expect(doc.cut.cuts[0].seam.kind).toBe('butt');
    expect(doc.cut.gap).toBeCloseTo(0.2, 6);
  });

  it('moves legacy seam offsets to the middle of their seam', () => {
    const legacy = JSON.parse(JSON.stringify(createDefaultProject())) as Record<string, unknown>;
    legacy.schemaVersion = 1;
    const cut = legacy.cut as ProjectDoc['cut'];
    cut.cuts = [
      {
        id: 'cut-1',
        a: { x: 0, y: -100 },
        b: { x: 0, y: 100 },
        seam: { ...cut.seam, kind: 'dovetail', position: 0.12 },
        seams: [{ ...cut.seam, kind: 'dovetail', position: 0.37 }],
      },
    ];
    const doc = normalizeProject(legacy);
    expect(doc.schemaVersion).toBe(2);
    expect(doc.cut.seam.position).toBe(0.5);
    expect(doc.cut.cuts[0].seam.position).toBe(0.5);
    expect(doc.cut.cuts[0].seams?.[0].position).toBe(0.5);
  });

  it('keeps per-seam seam overrides through normalization', () => {
    const doc = JSON.parse(JSON.stringify(createDefaultProject())) as ProjectDoc;
    doc.cut.cuts = [
      {
        id: 'cut-1',
        a: { x: 0, y: -100 },
        b: { x: 0, y: 100 },
        seam: { ...doc.cut.seam, kind: 'dovetail', width: 24 },
        seams: [
          { ...doc.cut.seam, kind: 'butt' },
          { ...doc.cut.seam, kind: 'dovetail', width: 48, depth: 12 },
        ],
      },
    ];
    const normalized = normalizeProject(doc);
    const cut = normalized.cut.cuts[0];
    expect(cut.seams?.[0].kind).toBe('butt');
    expect(cut.seams?.[1].width).toBe(48);
    expect(cut.seams?.[1].depth).toBe(12);
  });

  it('repaints every cut when the default seam changes', () => {
    const store = useProjectStore.getState();
    const id = store.addCut({ x: 0, y: -100 }, { x: 0, y: 100 });
    store.setCutSeam(id, { width: 30 }, 2);
    store.setCutSeamDefault({ kind: 'dovetail', width: 20 });
    const state = useProjectStore.getState();
    expect(state.doc.cut.seam.width).toBe(20);
    const cut = state.doc.cut.cuts.find((item) => item.id === id);
    expect(cut?.seam.width).toBe(20);
    // A shape change drops the per-seam overrides so every seam follows it.
    expect(cut?.seams).toBeUndefined();
  });

  it('writes seam settings to the chosen seam only', () => {
    const store = useProjectStore.getState();
    const id = store.addCut({ x: 0, y: -100 }, { x: 0, y: 100 });
    store.setCutSeam(id, { kind: 'dovetail', width: 30 }, 2);
    let cut = useProjectStore.getState().doc.cut.cuts.find((item) => item.id === id);
    expect(cut?.seams?.[2].kind).toBe('dovetail');
    expect(cut?.seams?.[2].width).toBe(30);
    expect(cut?.seams?.[1]).toBeUndefined();
    expect(cut?.seam.kind).toBe('dovetail');

    store.setCutSeam(id, { width: 20 }, 2);
    cut = useProjectStore.getState().doc.cut.cuts.find((item) => item.id === id);
    expect(cut?.seams?.[2].width).toBe(20);

    // Clearing a value hands it back to the cut template instead of resetting the seam.
    store.setCutSeam(id, { width: undefined }, 2);
    cut = useProjectStore.getState().doc.cut.cuts.find((item) => item.id === id);
    expect(cut?.seams?.[2].width).toBeUndefined();
    expect(cut?.seams?.[2].kind).toBe('dovetail');
    // Clearing the last key drops the override list entirely.
    store.setCutSeam(id, { kind: undefined }, 2);
    cut = useProjectStore.getState().doc.cut.cuts.find((item) => item.id === id);
    expect(cut?.seams).toBeUndefined();
    expect(cut?.seam.width).toBe(useProjectStore.getState().doc.cut.seam.width);

    store.setCutSeam(id, { kind: 'dovetail', width: 20 }, 2);
    store.applyCutSeamToAll(id, 2);
    cut = useProjectStore.getState().doc.cut.cuts.find((item) => item.id === id);
    expect(cut?.seams).toBeUndefined();
    expect(cut?.seam.kind).toBe('dovetail');
    expect(cut?.seam.width).toBe(20);
  });

  it('moves every path of a selected group', () => {
    const store = useProjectStore.getState();
    store.selectPaths(['p1', 'p2']);
    store.groupSelection();
    const groupId = useProjectStore.getState().doc.groups[0].id;
    store.selectGroup(groupId);
    store.moveSelectionBy(0, 12);
    const doc = useProjectStore.getState().doc;
    expect(doc.subpaths.find((item) => item.id === 'p1')?.nodes[0].y).toBeCloseTo(12, 6);
    expect(doc.subpaths.find((item) => item.id === 'p2')?.nodes[0].y).toBeCloseTo(42, 6);
    expect(doc.subpaths.find((item) => item.id === 'p3')?.nodes[0].y).toBeCloseTo(60, 6);
  });
});

describe('work area scaling and rulers', () => {
  it('keeps the drawing untouched while scaleModel is off', () => {
    const store = useProjectStore.getState();
    store.setWorkAreaSize({ width: 1200 });
    const state = useProjectStore.getState();
    expect(state.doc.workArea.width).toBe(1200);
    expect(state.doc.subpaths[0].nodes[0]).toMatchObject({ x: 0, y: 0 });
    expect(state.doc.subpaths[0].nodes[1].x).toBe(20);
  });

  it('scales paths, cuts and rulers with the work area when enabled', () => {
    const store = useProjectStore.getState();
    store.addCut({ x: 10, y: 0 }, { x: 10, y: 40 });
    const rulerId = store.addRuler({ x: 0, y: 0 }, { x: 30, y: 0 });
    store.setWorkAreaScaleModel(true);
    store.setWorkAreaSize({ width: 1200, height: 800 });
    const state = useProjectStore.getState();
    expect(state.doc.workArea.width).toBe(1200);
    expect(state.doc.workArea.height).toBe(800);
    // p1 is a 20 mm segment, doubled with the doubled work area.
    expect(state.doc.subpaths[0].nodes[1].x).toBe(40);
    expect(state.doc.cut.cuts[0].a.x).toBe(20);
    const ruler = state.doc.rulers.find((item) => item.id === rulerId);
    expect(ruler?.b.x).toBe(60);
  });

  it('calibrates a ruler and scales the document to the given length', () => {
    const store = useProjectStore.getState();
    const rulerId = store.addRuler({ x: 0, y: 0 }, { x: 50, y: 0 });
    const widthBefore = useProjectStore.getState().doc.workArea.width;
    store.calibrateRuler(rulerId, 100);
    const state = useProjectStore.getState();
    const ruler = state.doc.rulers.find((item) => item.id === rulerId);
    expect(ruler?.b.x).toBeCloseTo(100, 6);
    expect(state.doc.workArea.width).toBeCloseTo(widthBefore * 2, 6);
    expect(state.doc.subpaths[0].nodes[1].x).toBeCloseTo(40, 6);
  });

  it('moves and deletes rulers', () => {
    const store = useProjectStore.getState();
    const id = store.addRuler({ x: 0, y: 0 }, { x: 10, y: 0 });
    store.setRulerPoints(id, { x: 5, y: 5 }, { x: 15, y: 5 }, true);
    let state = useProjectStore.getState();
    expect(state.doc.rulers[0]).toMatchObject({ a: { x: 5, y: 5 }, b: { x: 15, y: 5 } });
    useProjectStore.getState().deleteRuler(id);
    state = useProjectStore.getState();
    expect(state.doc.rulers).toHaveLength(0);
  });
});
