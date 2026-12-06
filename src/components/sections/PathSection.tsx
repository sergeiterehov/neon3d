import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Menu,
  Paper,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconArrowBackUp,
  IconClipboard,
  IconDots,
  IconDownload,
  IconPencil,
  IconRoute,
  IconTrash,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard } from '../SectionCard';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';
import { createSampleSubpath } from '../../path/shapes';
import { makeId } from '../../lib/id';
import { flattenSubpath } from '../../path/segments';
import { pathToString } from '../../path/parse';
import { finishDrawing } from '../../lib/finishDrawing';

export function PathSection() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const activeSubpathId = useProjectStore((state) => state.activeSubpathId);
  const setActiveSubpath = useProjectStore((state) => state.setActiveSubpath);
  const fitPathsToWorkArea = useProjectStore((state) => state.fitPathsToWorkArea);
  const reverse = useProjectStore((state) => state.reverse);
  const toggleClosed = useProjectStore((state) => state.toggleClosed);
  const openModal = useUIStore((state) => state.openModal);
  const tool = useUIStore((state) => state.tool);
  const setTool = useUIStore((state) => state.setTool);

  const startDraw = () => {
    if (tool === 'pen') {
      finishDrawing();
      return;
    }
    const active = doc.subpaths.find((subpath) => subpath.id === activeSubpathId);
    if (active && !active.closed) {
      setTool('pen');
      return;
    }
    const id = makeId('path');
    commit((draft) => {
      draft.subpaths.push({ id, nodes: [], closed: false, seamOffset: 0 });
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

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(pathToString(doc.subpaths));
      notifications.show({ message: t('notifications.copied'), color: 'teal' });
    } catch {
      // clipboard can be blocked
    }
  };

  return (
    <SectionCard
      title={t('sections.path')}
      icon={<IconRoute size={13} />}
      description={t('path.instructions')}
      actions={
        <Tooltip label={t('path.copyD')} withArrow>
          <ActionIcon
            variant="subtle"
            size="sm"
            onClick={() => void copyPath()}
            aria-label={t('path.copyD')}
          >
            <IconClipboard size={14} />
          </ActionIcon>
        </Tooltip>
      }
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

      <Stack gap={6}>
        {doc.subpaths.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('path.noPaths')}
          </Text>
        ) : (
          doc.subpaths.map((subpath, index) => {
            const length = flattenSubpath(subpath).length;
            const active = subpath.id === activeSubpathId;
            return (
              <Paper
                key={subpath.id}
                withBorder
                p={6}
                radius="sm"
                onClick={() => setActiveSubpath(subpath.id)}
                style={{
                  cursor: 'pointer',
                  borderColor: active ? 'var(--mantine-color-teal-6)' : undefined,
                  background: active
                    ? 'light-dark(var(--mantine-color-teal-0), rgba(32,201,151,0.10))'
                    : undefined,
                }}
              >
                <Group justify="space-between" wrap="nowrap" gap={4}>
                  <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
                    <Badge size="xs" variant="light" color={active ? 'teal' : 'gray'} circle>
                      {index + 1}
                    </Badge>
                    <Text size="xs" fw={500} truncate>
                      {subpath.closed ? t('path.closed') : t('path.open')}
                    </Text>
                    <Text size="xs" c="dimmed" className="mono">
                      {length.toFixed(1)} mm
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
                        leftSection={<IconArrowBackUp size={14} />}
                        onClick={() => reverse(subpath.id)}
                      >
                        {t('path.reverse')}
                      </Menu.Item>
                      <Menu.Item onClick={() => toggleClosed(subpath.id)}>
                        {subpath.closed ? t('path.openPath') : t('path.closePath')}
                      </Menu.Item>
                      <Menu.Divider />
                      <Menu.Item
                        color="red"
                        leftSection={<IconTrash size={14} />}
                        onClick={() =>
                          commit((draft) => {
                            draft.subpaths = draft.subpaths.filter((sp) => sp.id !== subpath.id);
                          })
                        }
                      >
                        {t('common.delete')}
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Group>
              </Paper>
            );
          })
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
          onClick={() =>
            commit((draft) => {
              draft.subpaths = [];
            })
          }
        >
          {t('path.clear')}
        </Button>
      </Group>
    </SectionCard>
  );
}
