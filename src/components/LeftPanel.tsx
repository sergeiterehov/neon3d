import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  Menu,
  ScrollArea,
  Text,
  Tree,
  getTreeExpandedState,
  useTree,
  type TreeNodeData,
} from '@mantine/core';
import {
  IconArrowBackUp,
  IconCircleDot,
  IconCopy,
  IconFolder,
  IconFolderPlus,
  IconHammer,
  IconMaximize,
  IconLink,
  IconPolygon,
  IconPuzzle,
  IconScissors,
  IconStack2,
  IconTrash,
  IconUnlink,
  IconVectorBezierArc,
  IconVectorSpline,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { buildTree, descendantGroupIds, type TreeNode } from '../path/groups';
import { effectivePathColor, inheritedPathColor } from '../path/colors';
import { autoCutLines, boundsOfFaces, trimCutToNetwork, workAreaRing } from '../geometry/cuts';
import { notifications } from '@mantine/notifications';

const HOLE_COLOR = '#ff8b7a';
const CUT_COLOR = '#ff4d4d';
const CLONE_TEXT_COLOR = '#b197fc';

const ROOT_PATHS = 'root:paths';
const ROOT_HOLES = 'root:holes';
const ROOT_CUTS = 'root:cuts';
const ROOT_PARTS = 'root:parts';

export function LeftPanel() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const plan = usePlanStore((state) => state.plan);
  const pieces = useModelStore((state) => state.pieces);
  const selectPath = useProjectStore((state) => state.selectPath);
  const clearSelection = useProjectStore((state) => state.clearSelection);
  const deleteSelection = useProjectStore((state) => state.deleteSelection);
  const duplicateSelection = useProjectStore((state) => state.duplicateSelection);
  const cloneSelection = useProjectStore((state) => state.cloneSelection);
  const groupSelection = useProjectStore((state) => state.groupSelection);
  const joinSelectedPaths = useProjectStore((state) => state.joinSelectedPaths);
  const detachArcs = useProjectStore((state) => state.detachArcs);
  const ungroupSelection = useProjectStore((state) => state.ungroupSelection);
  const reverse = useProjectStore((state) => state.reverse);
  const toggleClosed = useProjectStore((state) => state.toggleClosed);
  const setPathKind = useProjectStore((state) => state.setPathKind);
  const fitSelection = useProjectStore((state) => state.fitSelectionToWorkArea);
  const fitAll = useProjectStore((state) => state.fitPathsToWorkArea);
  const deleteCut = useProjectStore((state) => state.deleteCut);
  const setCutEnabled = useProjectStore((state) => state.setCutEnabled);
  const setAutoSplit = useProjectStore((state) => state.setAutoSplit);
  const setCuts = useProjectStore((state) => state.setCuts);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const setTool = useUIStore((state) => state.setTool);
  const setRightTab = useUIStore((state) => state.setRightTab);
  const selectedPiece = useUIStore((state) => state.selectedPiece);
  const setSelectedPiece = useUIStore((state) => state.setSelectedPiece);
  const [menuValue, setMenuValue] = useState<string | null>(null);

  const pathName = useCallback(
    (id: string): string => {
      const index = doc.subpaths.findIndex((subpath) => subpath.id === id);
      const subpath = doc.subpaths[index];
      if (!subpath) return '';
      return subpath.name || `${t('path.defaultName')} ${index + 1}`;
    },
    [doc.subpaths, t],
  );

  const selectedValues = useMemo(
    () => [
      ...selectedPathIds.map((id) => `path:${id}`),
      ...selectedGroupIds.map((id) => `group:${id}`),
      ...(selectedCutId ? [`cut:${selectedCutId}`] : []),
      ...(selectedPiece ? [`piece:${selectedPiece}`] : []),
    ],
    [selectedPathIds, selectedGroupIds, selectedCutId, selectedPiece],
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
        value: ROOT_PARTS,
        label: t('cut.pieces'),
        children: (pieces ?? []).map((piece) => ({
          value: `piece:${piece.id}`,
          label: piece.label,
        })),
      },
    ],
    [doc.cut.cuts, pathName, pathNodes, pieces, plan?.holes, t],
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

  const handleNodeClick = (value: string, additive: boolean) => {
    const current = useProjectStore.getState();
    if (value.startsWith('piece:')) {
      current.clearSelection();
      setSelectedCut(null);
      setSelectedPiece(value.slice(6));
      return;
    }
    if (value === ROOT_PATHS || value === ROOT_HOLES || value === ROOT_CUTS ||
        value === ROOT_PARTS || value.startsWith('group:')) {
      tree.toggleExpanded(value);
    }
    if (value.startsWith('cut:')) {
      current.clearSelection();
      setSelectedPiece(null);
      setSelectedCut(value.slice(4));
      setRightTab('cut');
      return;
    }
    if (value.startsWith('hole:')) {
      const hole = plan?.holes[Number(value.slice(5))];
      if (hole) {
        current.selectPath(hole.subpathId, additive);
        setSelectedCut(null);
        setSelectedPiece(null);
        setRightTab('path');
      }
      return;
    }
    if (value.startsWith('group:')) {
      current.selectGroup(value.slice(6), additive);
      setSelectedCut(null);
      setSelectedPiece(null);
      setRightTab('path');
      return;
    }
    if (value.startsWith('path:')) {
      current.selectPath(value.slice(5), additive);
      setSelectedCut(null);
      setSelectedPiece(null);
      setRightTab('path');
      return;
    }
  };

  const autoCut = () => {
    const baseFaces = plan?.baseFaces ?? [];
    const ring = workAreaRing(doc.workArea);
    const bounds = boundsOfFaces(baseFaces, 10);
    if (!bounds) {
      notifications.show({ message: t('cut.noRoom'), color: 'orange' });
      return;
    }
    const lines = autoCutLines(bounds, doc.cut.printer);
    const trimmed = lines.map((line, index) =>
      trimCutToNetwork(
        ring,
        lines.filter((_, other) => other !== index),
        line.a,
        line.b,
      ),
    );
    setCuts(trimmed);
    setSelectedCut(null);
    if (!doc.cut.enabled) setCutEnabled(true);
    notifications.show({ message: t('cut.autoDone', { count: lines.length }), color: 'teal' });
  };

  const menuItems = (value: string): ReactNode => {
    if (value === ROOT_PATHS) {
      return (
        <>
          <Menu.Item
            leftSection={<IconStack2 size={14} />}
            onClick={() => setAutoSplit(!doc.stripAutoSplit)}
          >
            {t('path.autoSplit')}
          </Menu.Item>
          <Menu.Item leftSection={<IconMaximize size={14} />} onClick={() => fitAll()}>
            {t('path.fitAll')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item
            leftSection={<IconFolderPlus size={14} />}
            disabled={selectedPathIds.length === 0 && selectedGroupIds.length === 0}
            onClick={() => groupSelection()}
          >
            {t('path.group')}
          </Menu.Item>
        </>
      );
    }
    if (value === ROOT_HOLES) return <Menu.Item disabled>{t('holes.empty')}</Menu.Item>;
    if (value === ROOT_CUTS) {
      return (
        <>
          <Menu.Item leftSection={<IconScissors size={14} />} onClick={autoCut}>
            {t('cut.auto')}
          </Menu.Item>
          <Menu.Item leftSection={<IconScissors size={14} />} onClick={() => setTool('cut')}>
            {t('cut.add')}
          </Menu.Item>
          <Menu.Item
            leftSection={<IconScissors size={14} />}
            disabled={!doc.cut.enabled}
            onClick={() => setCutEnabled(false)}
          >
            {t('cut.disable')}
          </Menu.Item>
        </>
      );
    }
    if (value.startsWith('cut:')) {
      const id = value.slice(4);
      return (
        <>
          <Menu.Item
            onClick={() => {
              clearSelection();
              setSelectedCut(id);
              setRightTab('cut');
            }}
          >
            {t('cut.settings')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item
            color="red"
            leftSection={<IconTrash size={14} />}
            onClick={() => {
              deleteCut(id);
              if (selectedCutId === id) setSelectedCut(null);
            }}
          >
            {t('common.delete')}
          </Menu.Item>
        </>
      );
    }
    if (value.startsWith('group:')) {
      return (
        <>
          <Menu.Item leftSection={<IconFolderPlus size={14} />} onClick={() => groupSelection()}>
            {t('path.group')}
          </Menu.Item>
          <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => duplicateSelection()}>
            {t('path.duplicate')}
          </Menu.Item>
          <Menu.Item leftSection={<IconUnlink size={14} />} onClick={() => ungroupSelection()}>
            {t('path.ungroup')}
          </Menu.Item>
          <Menu.Item leftSection={<IconMaximize size={14} />} onClick={() => fitSelection()}>
            {t('path.fitSelection')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item
            color="red"
            leftSection={<IconTrash size={14} />}
            onClick={() => deleteSelection()}
          >
            {t('common.delete')}
          </Menu.Item>
        </>
      );
    }
    if (value.startsWith('path:')) {
      const id = value.slice(5);
      const subpath = doc.subpaths.find((item) => item.id === id);
      if (!subpath) return null;
      const inSelection =
        selectedPathIds.includes(id) ||
        (!!subpath.groupId &&
          selectedGroupIds.some((groupId) =>
            descendantGroupIds(doc.groups, groupId).has(subpath.groupId as string),
          ));
      const multi = selectedPathIds.length + selectedGroupIds.length > 1;
      if (multi && inSelection) {
        return (
          <>
            <Menu.Item
              leftSection={<IconVectorSpline size={14} />}
              onClick={() => {
                if (!joinSelectedPaths()) {
                  notifications.show({ message: t('strip.cannotFit'), color: 'orange' });
                }
              }}
            >
              {t('path.join')}
            </Menu.Item>
            <Menu.Item
              leftSection={<IconFolderPlus size={14} />}
              disabled={selectedGroupIds.length > 0}
              onClick={() => groupSelection()}
            >
              {t('path.group')}
            </Menu.Item>
            <Menu.Item leftSection={<IconUnlink size={14} />} onClick={() => ungroupSelection()}>
              {t('path.ungroup')}
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item
              leftSection={<IconCopy size={14} />}
              onClick={() => duplicateSelection()}
            >
              {t('path.duplicate')}
            </Menu.Item>
            <Menu.Item leftSection={<IconMaximize size={14} />} onClick={() => fitSelection()}>
              {t('path.fitSelection')}
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item
              color="red"
              leftSection={<IconTrash size={14} />}
              onClick={() => deleteSelection()}
            >
              {t('common.delete')}
            </Menu.Item>
          </>
        );
      }
      if (subpath.cloneOf) {
        return (
          <>
            <Menu.Item disabled>{t('path.cloneReadOnly')}</Menu.Item>
            <Menu.Divider />
            <Menu.Item
              color="red"
              leftSection={<IconTrash size={14} />}
              onClick={() => {
                selectPath(id);
                deleteSelection();
              }}
            >
              {t('common.delete')}
            </Menu.Item>
          </>
        );
      }
      return (
        <>
          <Menu.Item
            leftSection={<IconHammer size={14} />}
            onClick={() => setPathKind(id, subpath.kind === 'construction' ? 'strip' : 'construction')}
          >
            {subpath.kind === 'construction' ? t('path.makeStrip') : t('path.makeConstruction')}
          </Menu.Item>
          <Menu.Item leftSection={<IconArrowBackUp size={14} />} onClick={() => reverse(id)}>
            {t('path.reverse')}
          </Menu.Item>
          {subpath.arcs?.length ? (
            <Menu.Item
              leftSection={<IconVectorSpline size={14} />}
              onClick={() => detachArcs(id)}
            >
              {t('path.toSpline')}
            </Menu.Item>
          ) : null}
          <Menu.Item leftSection={<IconPolygon size={14} />} onClick={() => toggleClosed(id)}>
            {subpath.closed ? t('path.openPath') : t('path.closePath')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => duplicateSelection()}>
            {t('path.duplicate')}
          </Menu.Item>
          <Menu.Item leftSection={<IconLink size={14} />} onClick={() => cloneSelection()}>
            {t('path.clone')}
          </Menu.Item>
          <Menu.Item leftSection={<IconMaximize size={14} />} onClick={() => fitSelection()}>
            {t('path.fitSelection')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item
            color="red"
            leftSection={<IconTrash size={14} />}
            onClick={() => {
              selectPath(id);
              deleteSelection();
            }}
          >
            {t('common.delete')}
          </Menu.Item>
        </>
      );
    }
    return null;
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
            const index = subpath
              ? doc.subpaths.findIndex((item) => item.id === subpath.id)
              : -1;
            const tint = subpath
              ? subpath.cloneOf
                ? (inheritedPathColor(doc, subpath) ?? effectivePathColor(doc, subpath, index))
                : effectivePathColor(doc, subpath, index)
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
            const warning =
              cut && doc.cut.enabled && cut.joint.kind !== 'frame-bridge'
                ? !(plan?.cut?.joints ?? []).some((joint) => joint.cutId === cut.id)
                : false;
            return (
              <div
                {...elementProps}
                style={{ ...elementProps.style, position: 'relative', width: '100%' }}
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
                  {value === ROOT_PARTS ? (
                    <Text size="xs" c="dimmed" className="mono">
                      {pieces ? pieces.length : '—'}
                    </Text>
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
                  <Menu.Dropdown>{menuItems(value)}</Menu.Dropdown>
                </Menu>
              </div>
            );
          }}
        />
      </div>
    </ScrollArea>
  );
}
