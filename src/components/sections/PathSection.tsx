import { useMemo, useState } from 'react';
import {
  ActionIcon,
  Badge,
  Button,
  ColorPicker,
  ColorSwatch,
  Divider,
  Group,
  Menu,
  Paper,
  Popover,
  Stack,
  Switch,
  Text,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconArrowBackUp,
  IconArrowsJoin2,
  IconCopy,
  IconDots,
  IconDownload,
  IconFolder,
  IconFolderPlus,
  IconLink,
  IconPencil,
  IconRoute,
  IconScissors,
  IconStack2,
  IconTrash,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard } from '../SectionCard';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';
import { createSampleSubpath } from '../../path/shapes';
import { makeId } from '../../lib/id';
import { flattenSubpath } from '../../path/segments';
import { buildTree, effectivePathIds, type TreeNode } from '../../path/groups';
import { finishDrawing } from '../../lib/finishDrawing';

function PathColorControl({
  color,
  fallback,
  onChange,
}: {
  color?: string;
  fallback: string;
  onChange: (color: string | null) => void;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [draft, setDraft] = useState(color ?? fallback);

  return (
    <Popover
      opened={opened}
      onChange={(next) => {
        setOpened(next);
        if (next) setDraft(color ?? fallback);
      }}
      position="bottom-end"
      withArrow
      shadow="md"
      withinPortal
    >
      <Popover.Target>
        <button
          type="button"
          title={t('path.color')}
          aria-label={t('path.color')}
          onClick={(event) => {
            event.stopPropagation();
            setOpened((open) => !open);
          }}
          style={{
            border: 'none',
            background: 'none',
            padding: 2,
            cursor: 'pointer',
            display: 'flex',
          }}
        >
          <ColorSwatch color={color ?? fallback} size={14} />
        </button>
      </Popover.Target>
      <Popover.Dropdown onClick={(event) => event.stopPropagation()}>
        <Stack gap="xs">
          <ColorPicker value={draft} onChange={setDraft} format="hex" size="xs" />
          <Group justify="space-between">
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={() => {
                onChange(null);
                setOpened(false);
              }}
            >
              {t('common.reset')}
            </Button>
            <Button
              size="compact-xs"
              onClick={() => {
                onChange(draft);
                setOpened(false);
              }}
            >
              {t('common.apply')}
            </Button>
          </Group>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

export function PathSection() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const activeSubpathId = useProjectStore((state) => state.activeSubpathId);
  const setActiveSubpath = useProjectStore((state) => state.setActiveSubpath);
  const fitPathsToWorkArea = useProjectStore((state) => state.fitPathsToWorkArea);
  const reverse = useProjectStore((state) => state.reverse);
  const toggleClosed = useProjectStore((state) => state.toggleClosed);
  const selectPath = useProjectStore((state) => state.selectPath);
  const selectGroup = useProjectStore((state) => state.selectGroup);
  const clearSelection = useProjectStore((state) => state.clearSelection);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const duplicateSelection = useProjectStore((state) => state.duplicateSelection);
  const cloneSelection = useProjectStore((state) => state.cloneSelection);
  const deleteSelection = useProjectStore((state) => state.deleteSelection);
  const groupSelection = useProjectStore((state) => state.groupSelection);
  const ungroupSelection = useProjectStore((state) => state.ungroupSelection);
  const joinSelectedPaths = useProjectStore((state) => state.joinSelectedPaths);
  const setAutoSplit = useProjectStore((state) => state.setAutoSplit);
  const setPathColor = useProjectStore((state) => state.setPathColor);
  const setPathKind = useProjectStore((state) => state.setPathKind);
  const openModal = useUIStore((state) => state.openModal);
  const tool = useUIStore((state) => state.tool);
  const setTool = useUIStore((state) => state.setTool);

  const selectedSet = useMemo(
    () => new Set(effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds)),
    [doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds],
  );
  const tree = useMemo(() => buildTree(doc.groups, doc.subpaths), [doc.groups, doc.subpaths]);
  const hasSelection = selectedPathIds.length > 0 || selectedGroupIds.length > 0;
  const joinable = doc.subpaths.filter(
    (subpath) =>
      selectedSet.has(subpath.id) &&
      !subpath.cloneOf &&
      !subpath.closed &&
      subpath.nodes.length >= 2,
  ).length;

  const startDraw = () => {
    if (tool === 'pen') {
      finishDrawing();
      return;
    }
    const active = doc.subpaths.find((subpath) => subpath.id === activeSubpathId);
    if (active && !active.closed && !active.cloneOf && active.nodes.length === 0) {
      setTool('pen');
      return;
    }
    const id = makeId('path');
    const groupId = selectedGroupIds.length === 1 ? selectedGroupIds[0] : null;
    commit((draft) => {
      draft.subpaths.push({ id, nodes: [], closed: false, seamOffset: 0, groupId });
    });
    setActiveSubpath(id);
    setTool('pen');
  };

  const loadSample = () => {
    const sample = createSampleSubpath();
    commit((draft) => {
      draft.subpaths = [sample];
    });
    setActiveSubpath(sample.id);
    notifications.show({ message: t('notifications.sampleLoaded'), color: 'teal' });
  };

  const renderPath = (node: TreeNode & { kind: 'path' }, depth: number) => {
    const { subpath } = node;
    const index = doc.subpaths.findIndex((sp) => sp.id === subpath.id);
    const length = flattenSubpath(subpath).length;
    const active = subpath.id === activeSubpathId;
    const selected = selectedSet.has(subpath.id);
    return (
      <Paper
        key={subpath.id}
        withBorder
        p={6}
        radius="sm"
        onClick={(event) => {
          selectPath(subpath.id, event.shiftKey || event.metaKey || event.ctrlKey);
          setActiveSubpath(subpath.id);
        }}
        style={{
          cursor: 'pointer',
          marginLeft: depth * 12,
          borderColor: selected ? 'var(--mantine-color-teal-6)' : undefined,
          background: selected
            ? 'light-dark(var(--mantine-color-teal-0), rgba(32,201,151,0.10))'
            : undefined,
        }}
      >
        <Group justify="space-between" wrap="nowrap" gap={4}>
          <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
            <Badge size="xs" variant="light" color={active ? 'teal' : 'gray'} circle>
              {index + 1}
            </Badge>
            {subpath.cloneOf ? (
              <Tooltip label={t('path.cloneHint')} withArrow>
                <IconLink size={13} />
              </Tooltip>
            ) : null}
            <Text size="xs" fw={500} truncate>
              {subpath.closed ? t('path.closed') : t('path.open')}
            </Text>
            {subpath.kind === 'construction' ? (
              <Badge size="xs" variant="light" color="gray">
                {t('path.construction')}
              </Badge>
            ) : null}
            <Text size="xs" c="dimmed" className="mono">
              {length.toFixed(1)} mm
            </Text>
          </Group>
          <Group gap={4} wrap="nowrap">
            {subpath.cloneOf ? null : (
              <PathColorControl
                color={subpath.color}
                fallback="#93a4b8"
                onChange={(color) => setPathColor(subpath.id, color)}
              />
            )}
            <Menu position="bottom-end" withArrow>
            <Menu.Target>
              <ActionIcon
                size="xs"
                variant="subtle"
                onClick={(event) => event.stopPropagation()}
              >
                <IconDots size={14} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              {subpath.cloneOf ? (
                <Menu.Item disabled>{t('path.cloneReadOnly')}</Menu.Item>
              ) : (
                <>
                  <Menu.Item
                    onClick={() =>
                      setPathKind(
                        subpath.id,
                        subpath.kind === 'construction' ? 'strip' : 'construction',
                      )
                    }
                  >
                    {subpath.kind === 'construction'
                      ? t('path.makeStrip')
                      : t('path.makeConstruction')}
                  </Menu.Item>
                  <Menu.Divider />
                  <Menu.Item
                    leftSection={<IconArrowBackUp size={14} />}
                    onClick={() => reverse(subpath.id)}
                  >
                    {t('path.reverse')}
                  </Menu.Item>
                  <Menu.Item onClick={() => toggleClosed(subpath.id)}>
                    {subpath.closed ? t('path.openPath') : t('path.closePath')}
                  </Menu.Item>
                </>
              )}
              <Menu.Divider />
              <Menu.Item
                color="red"
                leftSection={<IconTrash size={14} />}
                onClick={() => {
                  selectPath(subpath.id);
                  deleteSelection();
                }}
              >
                {t('common.delete')}
              </Menu.Item>
            </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </Paper>
    );
  };

  const countPaths = (node: TreeNode): number => {
    if (node.kind === 'path') return 1;
    return node.children.reduce((count, child) => count + countPaths(child), 0);
  };

  const renderGroup = (node: TreeNode & { kind: 'group' }, depth: number) => {
    const { group, children } = node;
    const selected = selectedGroupIds.includes(group.id);
    const pathCount = children.reduce((count, child) => count + countPaths(child), 0);
    return (
      <Stack key={group.id} gap={6} style={{ marginLeft: depth * 12 }}>
        <Paper
          withBorder
          p={6}
          radius="sm"
          onClick={(event) => {
            selectGroup(group.id, event.shiftKey || event.metaKey || event.ctrlKey);
          }}
          style={{
            cursor: 'pointer',
            borderColor: selected ? 'var(--mantine-color-teal-6)' : undefined,
            background: selected
              ? 'light-dark(var(--mantine-color-teal-0), rgba(32,201,151,0.10))'
              : undefined,
          }}
        >
          <Group justify="space-between" wrap="nowrap" gap={4}>
            <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
              <IconFolder size={14} />
              <Text size="xs" fw={600} truncate>
                {group.name}
              </Text>
              <Text size="xs" c="dimmed" className="mono">
                {pathCount}
              </Text>
            </Group>
            <Menu position="bottom-end" withArrow>
              <Menu.Target>
                <ActionIcon
                  size="xs"
                  variant="subtle"
                  onClick={(event) => event.stopPropagation()}
                >
                  <IconDots size={14} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  leftSection={<IconFolderPlus size={14} />}
                  onClick={() => {
                    selectGroup(group.id);
                    groupSelection();
                  }}
                >
                  {t('path.group')}
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconCopy size={14} />}
                  onClick={() => {
                    selectGroup(group.id);
                    duplicateSelection();
                  }}
                >
                  {t('path.duplicate')}
                </Menu.Item>
                <Menu.Item
                  onClick={() => {
                    selectGroup(group.id);
                    ungroupSelection();
                  }}
                >
                  {t('path.ungroup')}
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  color="red"
                  leftSection={<IconTrash size={14} />}
                  onClick={() => {
                    selectGroup(group.id);
                    deleteSelection();
                  }}
                >
                  {t('common.delete')}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Paper>
        {children.map((child) =>
          child.kind === 'group' ? renderGroup(child, depth + 1) : renderPath(child, depth + 1),
        )}
      </Stack>
    );
  };

  return (
    <SectionCard
      title={t('sections.path')}
      icon={<IconRoute size={13} />}
      description={t('path.instructions')}
    >
      <Group grow gap={6}>
        <Button
          size="xs"
          variant="light"
          leftSection={<IconDownload size={14} />}
          onClick={() => openModal('import')}
        >
          SVG
        </Button>
        <Button
          size="xs"
          variant={tool === 'pen' ? 'filled' : 'light'}
          leftSection={<IconPencil size={14} />}
          onClick={startDraw}
        >
          {tool === 'pen' ? t('path.doneDrawing') : t('path.draw')}
        </Button>
        <Button size="xs" variant="light" onClick={fitPathsToWorkArea}>
          {t('common.fit')}
        </Button>
      </Group>

      <Group gap={2} wrap="nowrap">
        <Tooltip label={t('path.group')} withArrow openDelay={300}>
          <ActionIcon
            size="sm"
            variant="subtle"
            disabled={!hasSelection}
            onClick={groupSelection}
            aria-label={t('path.group')}
          >
            <IconFolderPlus size={15} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t('path.ungroup')} withArrow openDelay={300}>
          <ActionIcon
            size="sm"
            variant="subtle"
            disabled={!selectedGroupIds.length}
            onClick={ungroupSelection}
            aria-label={t('path.ungroup')}
          >
            <IconFolder size={15} />
          </ActionIcon>
        </Tooltip>
        <Divider orientation="vertical" mx={2} />
        <Tooltip label={t('path.join')} withArrow openDelay={300}>
          <ActionIcon
            size="sm"
            variant="subtle"
            disabled={joinable < 2}
            onClick={joinSelectedPaths}
            aria-label={t('path.join')}
          >
            <IconArrowsJoin2 size={15} />
          </ActionIcon>
        </Tooltip>
        <Divider orientation="vertical" mx={2} />
        <Tooltip label={t('path.duplicate')} withArrow openDelay={300}>
          <ActionIcon
            size="sm"
            variant="subtle"
            disabled={!hasSelection}
            onClick={duplicateSelection}
            aria-label={t('path.duplicate')}
          >
            <IconStack2 size={15} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t('path.clone')} withArrow openDelay={300}>
          <ActionIcon
            size="sm"
            variant="subtle"
            disabled={!hasSelection}
            onClick={cloneSelection}
            aria-label={t('path.clone')}
          >
            <IconLink size={15} />
          </ActionIcon>
        </Tooltip>
        <Divider orientation="vertical" mx={2} />
        <Tooltip label={t('common.delete')} withArrow openDelay={300}>
          <ActionIcon
            size="sm"
            variant="subtle"
            color="red"
            disabled={!hasSelection}
            onClick={deleteSelection}
            aria-label={t('common.delete')}
          >
            <IconTrash size={15} />
          </ActionIcon>
        </Tooltip>
      </Group>

      <Text size="xs" c="dimmed">
        {t('path.moveHint')}
      </Text>

      <Group justify="space-between">
        <Group gap={6}>
          <IconScissors size={14} />
          <Text size="xs">{t('path.autoSplit')}</Text>
        </Group>
        <Switch
          size="xs"
          aria-label={t('path.autoSplit')}
          checked={doc.stripAutoSplit}
          onChange={(event) => setAutoSplit(event.currentTarget.checked)}
        />
      </Group>
      <Text size="xs" c={doc.stripAutoSplit ? 'dimmed' : 'orange.4'}>
        {doc.stripAutoSplit ? t('path.autoSplitOn') : t('path.autoSplitOff')}
      </Text>

      <Stack gap={6}>
        {tree.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('path.noPaths')}
          </Text>
        ) : (
          tree.map((node) =>
            node.kind === 'group' ? renderGroup(node, 0) : renderPath(node, 0),
          )
        )}
      </Stack>

      <Group justify="space-between">
        <Button size="compact-xs" variant="subtle" onClick={loadSample}>
          {t('path.sample')}
        </Button>
        <Button
          size="compact-xs"
          variant="subtle"
          color="red"
          onClick={() => {
            commit((draft) => {
              draft.subpaths = [];
              draft.groups = [];
            });
            clearSelection();
          }}
        >
          {t('path.clear')}
        </Button>
      </Group>
    </SectionCard>
  );
}
