import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Menu,
  ScrollArea,
  Text,
  Tooltip,
  Tree,
  getTreeExpandedState,
  useTree,
  type TreeNodeData,
} from '@mantine/core';
import {
  IconCircleDot,
  IconFolder,
  IconRuler2,
  IconHammer,
  IconLink,
  IconPolygon,
  IconPuzzle,
  IconScissors,
  IconVectorBezierArc,
  IconVectorSpline,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useProjectStore, type TreeNodeDrop } from '../store/projectStore';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { buildTree, descendantGroupIds, type TreeNode } from '../path/groups';
import { effectivePathColor } from '../path/colors';
import { pathLabel } from '../path/clones';
import {
  ObjectMenuItems,
  ROOT_CUTS,
  ROOT_HOLES,
  ROOT_PATHS,
  ROOT_RULERS,
} from './ObjectMenuItems';
import { rulerLength } from '../lib/ruler';
import { countOversizedPieces, pieceBedFit } from '../geometry/pieces';

const HOLE_COLOR = '#ff8b7a';
const CUT_COLOR = '#ff4d4d';
const CLONE_TEXT_COLOR = '#b197fc';

const ROOT_PARTS = 'root:parts';

export function LeftPanel() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const plan = usePlanStore((state) => state.plan);
  const pieces = useModelStore((state) => state.pieces);
  const printer = useProjectStore((state) => state.doc.cut.printer);
  const oversizedCount = countOversizedPieces(pieces, printer);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const selectedRulerId = useUIStore((state) => state.selectedRulerId);
  const setSelectedRuler = useUIStore((state) => state.setSelectedRuler);
  const setRightTab = useUIStore((state) => state.setRightTab);
  const selectedPiece = useUIStore((state) => state.selectedPiece);
  const setSelectedPiece = useUIStore((state) => state.setSelectedPiece);
  const [menuValue, setMenuValue] = useState<string | null>(null);
  const [dragValue, setDragValue] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ value: string; mode: 'into' | 'before' | 'after' } | null>(
    null,
  );

  const pathName = useCallback(
    (id: string): string => {
      const subpath = doc.subpaths.find((item) => item.id === id);
      if (!subpath) return '';
      return pathLabel(doc.subpaths, subpath, t('path.defaultName'));
    },
    [doc.subpaths, t],
  );

  const selectedValues = useMemo(
    () => [
      ...selectedPathIds.map((id) => `path:${id}`),
      ...selectedGroupIds.map((id) => `group:${id}`),
      ...(selectedCutId ? [`cut:${selectedCutId}`] : []),
      ...(selectedRulerId ? [`ruler:${selectedRulerId}`] : []),
      ...(selectedPiece ? [`piece:${selectedPiece}`] : []),
    ],
    [selectedPathIds, selectedGroupIds, selectedCutId, selectedRulerId, selectedPiece],
  );

  const pathNodes = useMemo(() => {
    const convert = (node: TreeNode): TreeNodeData =>
      node.kind === 'group'
        ? {
            value: `group:${node.group.id}`,
            label: node.group.name,
            children: node.children.map(convert),
          }
        : {
            value: `path:${node.subpath.id}`,
            label: pathName(node.subpath.id),
          };
    return buildTree(doc.groups, doc.subpaths).map(convert);
  }, [doc.groups, doc.subpaths, pathName]);

  const data: TreeNodeData[] = useMemo(
    () => [
      { value: ROOT_PATHS, label: t('sections.path'), children: pathNodes },
      {
        value: ROOT_HOLES,
        label: t('sections.holes'),
        children: (plan?.holes ?? []).map((hole, index) => ({
          value: `hole:${index}`,
          label: `${index + 1} · ${pathName(hole.subpathId)}`,
        })),
      },
      {
        value: ROOT_CUTS,
        label: t('cut.title'),
        children: doc.cut.cuts.map((cut, index) => ({
          value: `cut:${cut.id}`,
          label: `${t('cut.item', { n: index + 1 })}`,
        })),
      },
      {
        value: ROOT_RULERS,
        label: t('sections.rulers'),
        children: doc.rulers.map((ruler, index) => ({
          value: `ruler:${ruler.id}`,
          label: t('ruler.item', { n: index + 1 }),
        })),
      },
      {
        value: ROOT_PARTS,
        label: t('cut.pieces'),
        children: (pieces ?? []).map((piece) => ({
          value: `piece:${piece.id}`,
          label: piece.label,
        })),
      },
    ],
    [doc.cut.cuts, doc.rulers, pathName, pathNodes, pieces, plan?.holes, t],
  );

  const [expandedState, setExpandedState] = useState<Record<string, boolean>>(() => {
    const expanded = getTreeExpandedState(data, '*');
    delete expanded[ROOT_PARTS];
    return expanded;
  });

  const tree = useTree({
    multiple: true,
    expandedState,
    onExpandedStateChange: setExpandedState,
    selectedState: selectedValues,
  });

  // A freshly created group opens up and comes into view, so the paths it now holds
  // stay where the user expects them. Selecting an existing group does not expand it:
  // the first click selects, the second one folds it.
  const knownGroups = useRef<string[]>(doc.groups.map((group) => group.id));
  useEffect(() => {
    const ids = doc.groups.map((group) => group.id);
    const fresh = ids.filter((id) => !knownGroups.current.includes(id));
    knownGroups.current = ids;
    if (fresh.length === 0) return;
    setExpandedState((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of fresh) {
        const key = `group:${id}`;
        if (!next[key]) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    const last = fresh[fresh.length - 1];
    requestAnimationFrame(() => {
      const row = document.querySelector(`[data-value="group:${last}"]`);
      if (row instanceof HTMLElement) row.scrollIntoView({ block: 'nearest' });
    });
  }, [doc.groups]);

  const handleNodeClick = (value: string, additive: boolean) => {
    const current = useProjectStore.getState();
    if (value.startsWith('piece:')) {
      current.clearSelection();
      setSelectedCut(null);
      setSelectedPiece(value.slice(6));
      return;
    }
    if (value === ROOT_PATHS || value === ROOT_HOLES || value === ROOT_CUTS ||
        value === ROOT_RULERS || value === ROOT_PARTS) {
      tree.toggleExpanded(value);
    }
    if (value.startsWith('ruler:')) {
      current.clearSelection();
      setSelectedCut(null);
      setSelectedPiece(null);
      setSelectedRuler(value.slice(6));
      setRightTab('ruler');
      return;
    }
    if (value.startsWith('cut:')) {
      current.clearSelection();
      setSelectedPiece(null);
      setSelectedRuler(null);
      setSelectedCut(value.slice(4));
      setRightTab('cut');
      return;
    }
    if (value.startsWith('hole:')) {
      const hole = plan?.holes[Number(value.slice(5))];
      if (hole) {
        current.selectPath(hole.subpathId, additive);
        setSelectedCut(null);
        setSelectedRuler(null);
        setSelectedPiece(null);
        setRightTab('path');
      }
      return;
    }
    if (value.startsWith('group:')) {
      const groupId = value.slice(6);
      const alreadySelected =
        current.selectedGroupIds.length === 1 &&
        current.selectedGroupIds[0] === groupId &&
        current.selectedPathIds.length === 0;
      if (alreadySelected) tree.toggleExpanded(value);
      current.selectGroup(groupId, additive);
      setSelectedCut(null);
      setSelectedRuler(null);
      setSelectedPiece(null);
      setRightTab('path');
      return;
    }
    if (value.startsWith('path:')) {
      current.selectPath(value.slice(5), additive);
      setSelectedCut(null);
      setSelectedRuler(null);
      setSelectedPiece(null);
      setRightTab('path');
      return;
    }
  };

  const dragSource = (value: string) =>
    value.startsWith('group:')
      ? ({ kind: 'group', id: value.slice(6) } as const)
      : value.startsWith('path:')
        ? ({ kind: 'path', id: value.slice(5) } as const)
        : null;

  /** Where the pointer sits on the row: the edges reorder, the middle drops into a group. */
  const dropModeFor = (
    event: React.DragEvent<HTMLElement>,
    value: string,
  ): 'into' | 'before' | 'after' => {
    if (value === ROOT_PATHS) return 'into';
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
    if (value.startsWith('group:')) {
      if (ratio < 0.3) return 'before';
      if (ratio > 0.7) return 'after';
      return 'into';
    }
    return ratio < 0.5 ? 'before' : 'after';
  };

  const canDrop = (sourceValue: string | null, targetValue: string, mode: 'into' | 'before' | 'after') => {
    if (!sourceValue || sourceValue === targetValue) return false;
    const source = dragSource(sourceValue);
    if (!source) return false;
    // A group cannot land inside itself.
    if (source.kind === 'group' && mode === 'into' && targetValue.startsWith('group:')) {
      const target = targetValue.slice(6);
      return !descendantGroupIds(doc.groups, source.id).has(target);
    }
    return true;
  };

  const dropSpec = (value: string, mode: 'into' | 'before' | 'after'): TreeNodeDrop => {
    if (mode === 'into') {
      return { type: 'into', groupId: value.startsWith('group:') ? value.slice(6) : null };
    }
    return value.startsWith('group:')
      ? { type: mode, kind: 'group', id: value.slice(6) }
      : { type: mode, kind: 'path', id: value.slice(5) };
  };

  const handleDrop = (event: React.DragEvent<HTMLElement>, value: string) => {
    event.preventDefault();
    event.stopPropagation();
    const sourceValue = dragValue ?? event.dataTransfer.getData('text/plain');
    const source = dragSource(sourceValue);
    const mode = drop && drop.value === value ? drop.mode : dropModeFor(event, value);
    setDragValue(null);
    setDrop(null);
    if (!source || !canDrop(sourceValue, value, mode)) return;
    useProjectStore.getState().moveTreeNode(source, dropSpec(value, mode));
    // Open the group that just received something, so the result is visible.
    const opened =
      value === ROOT_PATHS
        ? ROOT_PATHS
        : value.startsWith('group:')
          ? value
          : sourceValue.startsWith('group:')
            ? sourceValue
            : null;
    if (opened) {
      setExpandedState((prev) => (prev[opened] ? prev : { ...prev, [opened]: true }));
    }
  };

  return (
    <ScrollArea className="panel-scroll" scrollbarSize={8} h="100%">
      <div style={{ padding: 'var(--mantine-spacing-xs)' }}>
        <Tree
          data={data}
          tree={tree}
          withLines
          levelOffset="md"
          selectOnClick={false}
          renderNode={({ node, elementProps }) => {
            const value = node.value;
            const subpath = value.startsWith('path:')
              ? doc.subpaths.find((item) => item.id === value.slice(5))
              : undefined;
            const cut = value.startsWith('cut:')
              ? doc.cut.cuts.find((item) => item.id === value.slice(4))
              : undefined;
            const ruler = value.startsWith('ruler:')
              ? doc.rulers.find((item) => item.id === value.slice(6))
              : undefined;
            const piece = value.startsWith('piece:')
              ? pieces?.find((item) => item.id === value.slice(6))
              : undefined;
            const fit = piece ? pieceBedFit(piece, doc.cut.printer) : null;
            const oversized = !!fit && !fit.fits;
            const index = subpath
              ? doc.subpaths.findIndex((item) => item.id === subpath.id)
              : -1;
            const tint = value.startsWith('piece:') && oversized
              ? '#ff4d4d'
              : subpath
                ? effectivePathColor(doc, subpath, index)
                : value.startsWith('hole:')
                  ? HOLE_COLOR
                  : value.startsWith('cut:')
                    ? CUT_COLOR
                    : undefined;
            const labelTint = subpath
              ? subpath.cloneOf
                ? CLONE_TEXT_COLOR
                : subpath.kind === 'construction'
                  ? tint
                  : undefined
              : undefined;
            const icon =
              value === ROOT_PATHS || value.startsWith('group:') ? (
                <IconFolder size={14} />
              ) : value === ROOT_HOLES || value.startsWith('hole:') ? (
                <IconCircleDot size={14} />
              ) : value === ROOT_CUTS || value.startsWith('cut:') ? (
                <IconScissors size={14} />
              ) : value === ROOT_RULERS || value.startsWith('ruler:') ? (
                <IconRuler2 size={14} />
              ) : value === ROOT_PARTS || value.startsWith('piece:') ? (
                <IconPuzzle size={14} />
              ) : subpath?.arcs?.length ? (
                <IconVectorBezierArc size={14} />
              ) : subpath?.cloneOf ? (
                <IconLink size={14} />
              ) : subpath?.kind === 'construction' ? (
                <IconHammer size={14} />
              ) : subpath?.closed ? (
                <IconPolygon size={14} />
              ) : (
                <IconVectorSpline size={14} />
              );
            const inactive = !!cut && (plan?.cut?.inactiveCuts ?? []).includes(cut.id);
            const warning =
              cut && doc.cut.enabled && !inactive && cut.joint.kind !== 'frame-bridge'
                ? !(plan?.cut?.joints ?? []).some((joint) => joint.cutId === cut.id)
                : false;
            const draggable = value.startsWith('path:') || value.startsWith('group:');
            const dropTarget =
              value === ROOT_PATHS || value.startsWith('path:') || value.startsWith('group:');
            const dropMode = drop && drop.value === value ? drop.mode : null;
            return (
              <div
                {...elementProps}
                style={{ ...elementProps.style, position: 'relative', width: '100%' }}
                draggable={draggable}
                data-dragging={dragValue === value ? 'true' : undefined}
                data-drop={dropMode ?? undefined}
                onDragStart={(event) => {
                  if (!draggable) return;
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', value);
                  setDragValue(value);
                }}
                onDragEnd={() => {
                  setDragValue(null);
                  setDrop(null);
                }}
                onDragOver={(event) => {
                  if (!dropTarget) return;
                  const probe = dragValue ?? event.dataTransfer.getData('text/plain');
                  const mode = dropModeFor(event, value);
                  if (!canDrop(probe, value, mode)) return;
                  event.preventDefault();
                  event.stopPropagation();
                  event.dataTransfer.dropEffect = 'move';
                  setDrop((prev) =>
                    prev && prev.value === value && prev.mode === mode ? prev : { value, mode },
                  );
                }}
                onDragLeave={() => {
                  setDrop((prev) => (prev && prev.value === value ? null : prev));
                }}
                onDrop={(event) => handleDrop(event, value)}
                onClick={(event) => {
                  event.stopPropagation();
                  handleNodeClick(
                    value,
                    event.metaKey || event.ctrlKey || event.shiftKey,
                  );
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenuValue(value);
                }}
              >
                <div className="tree-row">
                  <span className="tree-row-icon" style={tint ? { color: tint } : undefined}>
                    {icon}
                  </span>
                  <span
                    className="tree-row-label"
                    style={labelTint ? { color: labelTint } : undefined}
                  >
                    {node.label}
                  </span>
                  {warning ? (
                    <span className="tree-row-warning">!</span>
                  ) : null}
                  {cut ? (
                    <Text size="xs" c="dimmed" className="mono">
                      {Math.round((Math.atan2(cut.b.y - cut.a.y, cut.b.x - cut.a.x) * 180) / Math.PI)}°
                    </Text>
                  ) : null}
                  {ruler ? (
                    <Text size="xs" c="dimmed" className="mono">
                      {rulerLength(ruler).toFixed(1)}
                    </Text>
                  ) : null}
                  {oversized && fit ? (
                    <Tooltip label={t('cut.pieceExcess', { value: fit.excess.toFixed(1) })} withArrow>
                      <Text size="xs" c="red" className="mono">
                        +{fit.excess.toFixed(1)}
                      </Text>
                    </Tooltip>
                  ) : null}
                  {value === ROOT_PARTS ? (
                    <>
                      <Text size="xs" c="dimmed" className="mono">
                        {pieces ? pieces.length : '—'}
                      </Text>
                      {oversizedCount > 0 ? (
                        <Tooltip
                          label={t('cut.piecesTooLarge', { count: oversizedCount })}
                          withArrow
                        >
                          <Text size="xs" c="red" fw={700} className="mono">
                            !{oversizedCount}
                          </Text>
                        </Tooltip>
                      ) : null}
                    </>
                  ) : null}
                </div>
                <Menu
                  opened={menuValue === value}
                  onChange={(opened) => setMenuValue(opened ? value : null)}
                  position="bottom-start"
                  withArrow
                  withinPortal
                  shadow="md"
                >
                  <Menu.Target>
                    <span
                      style={{ position: 'absolute', left: 0, bottom: 0, width: 1, height: 1 }}
                    />
                  </Menu.Target>
                  <Menu.Dropdown><ObjectMenuItems value={value} /></Menu.Dropdown>
                </Menu>
              </div>
            );
          }}
        />
      </div>
    </ScrollArea>
  );
}
