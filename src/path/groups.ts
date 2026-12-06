import type { PathGroup, Subpath } from '../types/project';

export interface PathTreeNode {
  kind: 'path';
  id: string;
  depth: number;
  subpath: Subpath;
}

export interface GroupTreeNode {
  kind: 'group';
  id: string;
  depth: number;
  group: PathGroup;
  children: TreeNode[];
}

export type TreeNode = PathTreeNode | GroupTreeNode;

export function groupChildren(
  groups: PathGroup[],
  subpaths: Subpath[],
  parentId: string | null,
): { groups: PathGroup[]; subpaths: Subpath[] } {
  return {
    groups: groups.filter((group) => (group.parentId ?? null) === parentId),
    subpaths: subpaths.filter((subpath) => (subpath.groupId ?? null) === parentId),
  };
}

export function buildTree(
  groups: PathGroup[],
  subpaths: Subpath[],
  parentId: string | null = null,
  depth = 0,
  seen: Set<string> = new Set(),
): TreeNode[] {
  const { groups: childGroups, subpaths: childPaths } = groupChildren(
    groups,
    subpaths,
    parentId,
  );
  const result: TreeNode[] = [];
  for (const group of childGroups) {
    if (seen.has(group.id)) continue;
    seen.add(group.id);
    result.push({
      kind: 'group',
      id: group.id,
      depth,
      group,
      children: buildTree(groups, subpaths, group.id, depth + 1, seen),
    });
  }
  for (const subpath of childPaths) {
    result.push({ kind: 'path', id: subpath.id, depth, subpath });
  }
  return result;
}

export function descendantGroupIds(groups: PathGroup[], groupId: string): Set<string> {
  const result = new Set<string>();
  const visit = (id: string) => {
    if (result.has(id)) return;
    result.add(id);
    for (const group of groups) {
      if (group.parentId === id) visit(group.id);
    }
  };
  visit(groupId);
  return result;
}

export function descendantPathIds(
  groups: PathGroup[],
  subpaths: Subpath[],
  groupId: string,
): string[] {
  const groupIds = descendantGroupIds(groups, groupId);
  return subpaths
    .filter((subpath) => subpath.groupId && groupIds.has(subpath.groupId))
    .map((subpath) => subpath.id);
}

export function effectivePathIds(
  groups: PathGroup[],
  subpaths: Subpath[],
  selectedGroupIds: string[],
  selectedPathIds: string[],
): string[] {
  const ids = new Set(selectedPathIds);
  for (const groupId of selectedGroupIds) {
    for (const id of descendantPathIds(groups, subpaths, groupId)) ids.add(id);
  }
  return Array.from(ids);
}

/** Groups whose ancestors are not selected as well. */
export function topLevelGroups(groups: PathGroup[], ids: string[]): string[] {
  const selected = new Set(ids);
  return ids.filter((id) => {
    let parent = groups.find((group) => group.id === id)?.parentId ?? null;
    while (parent) {
      if (selected.has(parent)) return false;
      parent = groups.find((group) => group.id === parent)?.parentId ?? null;
    }
    return true;
  });
}

