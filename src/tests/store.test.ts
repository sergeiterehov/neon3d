import { beforeEach, describe, expect, it } from 'vitest';
import { useProjectStore } from '../store/projectStore';
import { createDefaultProject } from '../lib/defaults';
import type { ProjectDoc, Subpath } from '../types/project';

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

  it('stores per-path display colour and construction kind', () => {
    const store = useProjectStore.getState();
    store.setPathColor('p1', '#ff3366');
    expect(useProjectStore.getState().doc.subpaths[0].color).toBe('#ff3366');
    store.setPathColor('p1', null);
    expect(useProjectStore.getState().doc.subpaths[0].color).toBeUndefined();
    store.setPathKind('p1', 'construction');
    expect(useProjectStore.getState().doc.subpaths[0].kind).toBe('construction');
    store.setPathKind('p1', 'strip');
    expect(useProjectStore.getState().doc.subpaths[0].kind).toBe('strip');
  });

  it('toggles strip auto-split in the document', () => {
    const store = useProjectStore.getState();
    expect(store.doc.stripAutoSplit).toBe(false);
    store.setAutoSplit(true);
    expect(useProjectStore.getState().doc.stripAutoSplit).toBe(true);
    expect(useProjectStore.getState().past.length).toBeGreaterThan(0);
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
