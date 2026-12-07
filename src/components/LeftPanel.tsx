import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  ActionIcon,
  Badge,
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
  IconArrowBackUp,
  IconCircleDot,
  IconCopy,
  IconDots,
  IconFolder,
  IconFolderPlus,
  IconLink,
  IconRoute,
  IconScissors,
  IconStack2,
  IconTrash,
  IconUnlink,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { buildTree, type TreeNode } from '../path/groups';
import { autoCutLines, boundsOfFaces, trimCutToNetwork } from '../geometry/cuts';
import { notifications } from '@mantine/notifications';

const ROOT_PATHS = 'root:paths';
const ROOT_HOLES = 'root:holes';
const ROOT_CUTS = 'root:cuts';

export function LeftPanel() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const plan = usePlanStore((state) => state.plan);
  const selectPath = useProjectStore((state) => state.selectPath);
  const selectGroup = useProjectStore((state) => state.selectGroup);
  const clearSelection = useProjectStore((state) => state.clearSelection);
  const deleteSelection = useProjectStore((state) => state.deleteSelection);
  const duplicateSelection = useProjectStore((state) => state.duplicateSelection);
  const cloneSelection = useProjectStore((state) => state.cloneSelection);
  const groupSelection = useProjectStore((state) => state.groupSelection);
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
    ],
    [selectedPathIds, selectedGroupIds, selectedCutId],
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
          label: `${t('holes.item', { n: index + 1 })} · ${pathName(hole.subpathId)}`,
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
    ],
    [doc.cut.cuts, pathName, pathNodes, plan?.holes, t],
  );

  const tree = useTree({
    multiple: true,
    initialExpandedState: getTreeExpandedState(data, '*'),
    selectedState: selectedValues,
    onSelectedStateChange: (values) => {
      const current = useProjectStore.getState();
      const isPath = (value: string) => value.startsWith('path:');
      const isGroup = (value: string) => value.startsWith('group:');
      const added = [...values].reverse().find((value) => !selectedValues.includes(value));
      if (!added) {
        current.selectPaths(values.filter(isPath).map((value) => value.slice(5)));
        for (const value of values.filter(isGroup)) current.selectGroup(value.slice(6), true);
        return;
      }
      if (added.startsWith('cut:')) {
        current.clearSelection();
        setSelectedCut(added.slice(4));
        setRightTab('cut');
        return;
      }
      if (added.startsWith('hole:')) {
        const hole = plan?.holes[Number(added.slice(5))];
        if (hole) {
          current.selectPath(hole.subpathId);
          setSelectedCut(null);
          setRightTab('path');
        }
        return;
      }
      if (added === ROOT_PATHS || added === ROOT_HOLES || added === ROOT_CUTS) {
        tree.setSelectedState(selectedValues);
        return;
      }
      current.clearSelection();
      current.selectPaths(values.filter(isPath).map((value) => value.slice(5)));
      for (const value of values.filter(isGroup)) current.selectGroup(value.slice(6), true);
      setSelectedCut(null);
      setRightTab('path');
    },
  });

  const autoCut = () => {
    const baseFaces = plan?.baseFaces ?? [];
    const bounds = boundsOfFaces(baseFaces, 10);
    if (!bounds) {
      notifications.show({ message: t('cut.noRoom'), color: 'orange' });
      return;
    }
    const lines = autoCutLines(bounds, doc.cut.printer);
    const trimmed = lines.map((line, index) =>
      trimCutToNetwork(
        baseFaces,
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

  const selectNode = (value: string) => {
    if (value.startsWith('path:')) selectPath(value.slice(5));
    else if (value.startsWith('group:')) selectGroup(value.slice(6));
    else if (value.startsWith('cut:')) setSelectedCut(value.slice(4));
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
          <Menu.Item leftSection={<IconArrowBackUp size={14} />} onClick={() => fitAll()}>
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
          <Menu.Item leftSection={<IconArrowBackUp size={14} />} onClick={() => fitSelection()}>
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
            onClick={() => setPathKind(id, subpath.kind === 'construction' ? 'strip' : 'construction')}
          >
            {subpath.kind === 'construction' ? t('path.makeStrip') : t('path.makeConstruction')}
          </Menu.Item>
          <Menu.Item leftSection={<IconArrowBackUp size={14} />} onClick={() => reverse(id)}>
            {t('path.reverse')}
          </Menu.Item>
          <Menu.Item onClick={() => toggleClosed(id)}>
            {subpath.closed ? t('path.openPath') : t('path.closePath')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => duplicateSelection()}>
            {t('path.duplicate')}
          </Menu.Item>
          <Menu.Item leftSection={<IconLink size={14} />} onClick={() => cloneSelection()}>
            {t('path.clone')}
          </Menu.Item>
          <Menu.Item leftSection={<IconArrowBackUp size={14} />} onClick={() => fitSelection()}>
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
          selectOnClick
          withLines
          levelOffset="md"
          renderNode={({ node, elementProps }) => {
            const value = node.value;
            const subpath = value.startsWith('path:')
              ? doc.subpaths.find((item) => item.id === value.slice(5))
              : undefined;
            const cut = value.startsWith('cut:')
              ? doc.cut.cuts.find((item) => item.id === value.slice(4))
              : undefined;
            const icon =
              value === ROOT_PATHS || value.startsWith('group:') ? (
                <IconFolder size={14} />
              ) : value === ROOT_HOLES || value.startsWith('hole:') ? (
                <IconCircleDot size={14} />
              ) : value === ROOT_CUTS || value.startsWith('cut:') ? (
                <IconScissors size={14} />
              ) : subpath?.closed ? (
                <IconCircleDot size={14} />
              ) : (
                <IconRoute size={14} />
              );
            const warning =
              cut && doc.cut.enabled && cut.joint.kind !== 'frame-bridge'
                ? !(plan?.cut?.joints ?? []).some((joint) => joint.cutId === cut.id)
                : false;
            return (
              <div
                {...elementProps}
                style={{ ...elementProps.style, position: 'relative', width: '100%' }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  selectNode(value);
                  setMenuValue(value);
                }}
              >
                <div className={`tree-row${elementProps['data-selected'] ? ' is-selected' : ''}`}>
                  <span className="tree-row-icon">{icon}</span>
                  <span className="tree-row-label">{node.label}</span>
                  {subpath?.cloneOf ? (
                    <Tooltip label={t('path.cloneHint')} withArrow>
                      <IconLink size={12} />
                    </Tooltip>
                  ) : null}
                  {subpath?.kind === 'construction' ? (
                    <Badge size="xs" variant="light" color="gray">
                      {t('path.construction')}
                    </Badge>
                  ) : null}
                  {warning ? (
                    <Badge size="xs" variant="light" color="orange">
                      !
                    </Badge>
                  ) : null}
                  {cut ? (
                    <Text size="xs" c="dimmed" className="mono">
                      {Math.round((Math.atan2(cut.b.y - cut.a.y, cut.b.x - cut.a.x) * 180) / Math.PI)}°
                    </Text>
                  ) : null}
                  <ActionIcon
                    size="xs"
                    variant="subtle"
                    className="tree-row-menu"
                    onClick={(event) => {
                      event.stopPropagation();
                      selectNode(value);
                      setMenuValue(value);
                    }}
                  >
                    <IconDots size={13} />
                  </ActionIcon>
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
