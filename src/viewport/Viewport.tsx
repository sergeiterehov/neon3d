import { Suspense, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import {
  ActionIcon,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
} from '@mantine/core';
import {
  IconAlertCircle,
  IconDownload,
  IconPencil,
  IconRoute,
  IconX,
} from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { Scene } from './Scene';
import { ViewportToolbar } from './ViewportToolbar';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { useModelStore } from '../store/modelStore';
import { createSampleSubpath } from '../path/shapes';

function BuildStatus() {
  const { t } = useTranslation();
  const occtReady = useModelStore((state) => state.occtReady);
  const building = useModelStore((state) => state.building);
  const progress = useModelStore((state) => state.progress);
  const error = useModelStore((state) => state.error);
  const setError = useModelStore((state) => state.setError);

  if (occtReady && !building && !error) return null;
  return (
    <div className="overlay overlay-top-center" style={{ top: 66 }}>
      <Paper className="glass" px="sm" py={6} radius="md">
        <Group gap={8} wrap="nowrap">
          {error ? (
            <IconAlertCircle size={16} color="var(--mantine-color-red-5)" />
          ) : (
            <Loader size={13} />
          )}
          <Text size="xs" c={error ? 'red.4' : 'dimmed'} className="mono">
            {error
              ? error
              : occtReady
                ? `${t('model.building')} ${Math.round(progress * 100)}%`
                : t('model.waiting')}
          </Text>
          {error ? (
            <ActionIcon size="xs" variant="subtle" onClick={() => setError(null)} aria-label={t('common.close')}>
              <IconX size={12} />
            </ActionIcon>
          ) : null}
        </Group>
      </Paper>
    </div>
  );
}

function Hint() {
  const { t } = useTranslation();
  const tool = useUIStore((state) => state.tool);
  const mode = useUIStore((state) => state.mode);
  const text =
    tool === 'pen'
      ? t('path.editHint')
      : tool === 'arc'
        ? t('viewport.arcHint')
        : tool === 'cut'
          ? t('viewport.cutHint')
          : tool === 'ruler'
            ? t('viewport.rulerHint')
          : mode === '2d'
          ? t('viewport.navigate2d')
          : t('viewport.zoomHint');
  return (
    <div className="overlay overlay-bottom-left">
      <Paper className="glass" px="sm" py={6} radius="md">
        <Text size="xs" c="dimmed" lh={1.35}>
          {text}
        </Text>
      </Paper>
    </div>
  );
}

function EmptyState() {
  const { t } = useTranslation();
  const count = useProjectStore((state) => state.doc.subpaths.length);
  const commit = useProjectStore((state) => state.commit);
  const setTool = useUIStore((state) => state.setTool);
  const openModal = useUIStore((state) => state.openModal);
  const tool = useUIStore((state) => state.tool);
  const [dismissed, setDismissed] = useState(false);

  if (count > 0 || tool === 'pen' || dismissed) return null;

  return (
    <div className="empty-hero">
      <Paper className="glass empty-card" p="lg" radius="lg" pos="relative">
        <Tooltip label={t('common.close')} withArrow>
          <ActionIcon
            className="empty-card-close"
            size="sm"
            variant="subtle"
            color="gray"
            aria-label={t('common.close')}
            onClick={() => setDismissed(true)}
          >
            <IconX size={14} />
          </ActionIcon>
        </Tooltip>
        <Stack align="center" gap="sm">
          <ThemeIcon size={44} radius="lg" variant="light" color="teal">
            <IconRoute size={24} />
          </ThemeIcon>
          <div>
            <Text fw={600}>{t('path.emptyHint')}</Text>
            <Text size="xs" c="dimmed" mt={4}>
              {t('path.instructions')}
            </Text>
          </div>
          <Group gap="xs" wrap="nowrap">
            <Button
              size="xs"
              leftSection={<IconDownload size={14} />}
              onClick={() => openModal('import')}
            >
              {t('path.importSvg')}
            </Button>
            <Button
              size="xs"
              variant="light"
              leftSection={<IconPencil size={14} />}
              onClick={() => setTool('pen')}
            >
              {t('path.draw')}
            </Button>
            <Button
              size="xs"
              variant="subtle"
              onClick={() => {
                const sample = createSampleSubpath();
                commit((draft) => {
                  draft.subpaths = [sample];
                });
                notifications.show({ message: t('notifications.sampleLoaded'), color: 'teal' });
              }}
            >
              {t('path.sample')}
            </Button>
          </Group>
        </Stack>
      </Paper>
    </div>
  );
}

export function Viewport() {
  return (
    <div className="viewport-root">
      <Canvas
        className="viewport-canvas"
        orthographic
        dpr={[1, 2]}
        gl={{ antialias: true }}
        camera={{ position: [0, 0, 1200], zoom: 1, near: 0.1, far: 10000 }}
      >
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </Canvas>
      <ViewportToolbar />
      <BuildStatus />
      <Hint />
      <EmptyState />
    </div>
  );
}
