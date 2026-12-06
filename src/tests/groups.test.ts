import { describe, expect, it } from 'vitest';
import { buildTree, descendantGroupIds, descendantPathIds, effectivePathIds, topLevelGroups } from '../path/groups';
import type { PathGroup, Subpath } from '../types/project';
import { createDefaultProject, normalizeProject } from '../lib/defaults';

const node = (x: number, y: number) => ({ x, y });
const path = (id: string, groupId: string | null = null): Subpath => ({
  id,
  closed: false,
  seamOffset: 0,
  groupId,
  nodes: [node(0, 0), node(10, 0)],
});
const group = (id: string, parentId: string | null = null): PathGroup => ({
  id,
  name: id,
  parentId,
});

describe('path groups', () => {
  const groups = [group('outer'), group('inner', 'outer')];
  const subpaths = [path('a', 'outer'), path('b', 'inner'), path('c')];

  it('builds a nested tree', () => {
    const tree = buildTree(groups, subpaths);
    expect(tree).toHaveLength(2);
    const outer = tree[0];
    expect(outer.kind).toBe('group');
    if (outer.kind !== 'group') return;
    expect(outer.children.map((child) => child.id)).toEqual(['inner', 'a']);
    expect(tree[1].kind).toBe('path');
  });

  it('collects descendants and effective paths', () => {
    expect(Array.from(descendantGroupIds(groups, 'outer'))).toEqual(['outer', 'inner']);
    expect(descendantPathIds(groups, subpaths, 'outer').sort()).toEqual(['a', 'b']);
    expect(effectivePathIds(groups, subpaths, ['outer'], ['c']).sort()).toEqual(['a', 'b', 'c']);
  });

  it('drops nested groups when their ancestor is selected', () => {
    expect(topLevelGroups(groups, ['outer', 'inner'])).toEqual(['outer']);
    expect(topLevelGroups(groups, ['inner'])).toEqual(['inner']);
  });
});

describe('normalizeProject groups', () => {
  it('keeps valid groups and clears orphans', () => {
    const base = createDefaultProject();
    const doc = normalizeProject({
      ...base,
      groups: [group('g1'), group('g2', 'g1'), { id: 'g3', name: 'x', parentId: 'missing' }],
      subpaths: [
        { ...path('p1', 'g1') },
        { ...path('p2', 'missing') },
      ],
    });
    expect(doc.groups.map((item) => item.id)).toEqual(['g1', 'g2', 'g3']);
    expect(doc.groups.find((item) => item.id === 'g3')?.parentId).toBeNull();
    expect(doc.subpaths.find((item) => item.id === 'p1')?.groupId).toBe('g1');
    expect(doc.subpaths.find((item) => item.id === 'p2')?.groupId).toBeNull();
  });

  it('breaks parent cycles', () => {
    const base = createDefaultProject();
    const doc = normalizeProject({
      ...base,
      groups: [
        { id: 'a', name: 'A', parentId: 'b' },
        { id: 'b', name: 'B', parentId: 'a' },
      ],
      subpaths: [path('p1', 'a')],
    });
    expect(doc.groups.some((item) => item.parentId === null)).toBe(true);
    const tree = buildTree(doc.groups, doc.subpaths);
    expect(tree).toHaveLength(1);
  });

  it('defaults to an empty group list for older files', () => {
    const base = createDefaultProject();
    const older = { ...base } as Record<string, unknown>;
    delete older.groups;
    expect(normalizeProject(older).groups).toEqual([]);
  });
});
