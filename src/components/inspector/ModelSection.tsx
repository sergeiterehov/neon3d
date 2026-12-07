import {
  Alert,
  Button,
  Checkbox,
  Group,
  Loader,
  SegmentedControl,
  Slider,
  Stack,
  Text,
} from '@mantine/core';
import { IconAlertCircle, IconBox, IconRefresh } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { useModelStore } from '../../store/modelStore';
import { useUIStore } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import { ensureModelBuilt } from '../../geometry/useModelBuild';
import { usePlanStore } from '../../store/planStore';


export function ModelSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t, i18n } = useTranslation();
  const nf = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }),
    [i18n.language],
  );
  const stats = useModelStore((state) => state.stats);
  const building = useModelStore((state) => state.building);
  const occtReady = useModelStore((state) => state.occtReady);
  const error = useModelStore((state) => state.error);
  const explode = useUIStore((state) => state.explode);
  const setExplode = useUIStore((state) => state.setExplode);
  const baseDisplay = useUIStore((state) => state.baseDisplay);
  const frameDisplay = useUIStore((state) => state.frameDisplay);
  const setBaseDisplay = useUIStore((state) => state.setBaseDisplay);
  const setFrameDisplay = useUIStore((state) => state.setFrameDisplay);
  const showEdges = useUIStore((state) => state.showEdges);
  const setShowEdges = useUIStore((state) => state.setShowEdges);
  const mode = useUIStore((state) => state.mode);
  const modelOpacity = useUIStore((state) => state.modelOpacity);
  const setModelOpacity = useUIStore((state) => state.setModelOpacity);
  const doc = useProjectStore((state) => state.doc);
  const buildRevision = useModelStore((state) => state.buildRevision);
  const planRevision = usePlanStore((state) => state.plan?.revision ?? -1);
  const dirty = planRevision !== buildRevision;

  const bbox = stats?.bbox;
  const dims = bbox
    ? [bbox.max[0] - bbox.min[0], bbox.max[1] - bbox.min[1], bbox.max[2] - bbox.min[2]]
    : null;

  return (
    <SectionCard
      variant={variant}
      title={t('sections.model')}
      icon={<IconBox size={13} />}
      actions={
        building ? (
          <Group gap={6}>
            <Loader size={12} />
            <Text size="xs" c="dimmed">
              {t('model.building')}
            </Text>
          </Group>
        ) : null
      }
    >
      {error ? (
        <Alert color="red" variant="light" icon={<IconAlertCircle size={15} />}>
          <Text size="xs">{error}</Text>
        </Alert>
      ) : null}

      {stats ? (
        <Stack gap={3}>
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {t('model.base')}
            </Text>
            <Text size="xs" className="mono">
              {nf.format(stats.baseVolume)} {t('units.mm3')}
            </Text>
          </Group>
          {stats.frameVolume > 0 ? (
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                {t('model.frame')}
              </Text>
              <Text size="xs" className="mono">
                {nf.format(stats.frameVolume)} {t('units.mm3')}
              </Text>
            </Group>
          ) : null}
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {t('model.cavity')}
            </Text>
            <Text size="xs" className="mono">
              {nf.format(stats.cavityVolume)} {t('units.mm3')}
            </Text>
          </Group>
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {t('model.area')}
            </Text>
            <Text size="xs" className="mono">
              {nf.format(stats.baseArea)} {t('units.mm2')}
            </Text>
          </Group>
          {dims ? (
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                {t('model.bbox')}
              </Text>
              <Text size="xs" className="mono">
                {dims.map((d) => d.toFixed(1)).join(' × ')} mm
              </Text>
            </Group>
          ) : null}
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {t('model.triangles')}
            </Text>
            <Text size="xs" className="mono">
              {nf.format(stats.triangles)}
            </Text>
          </Group>
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {t('model.buildTime')}
            </Text>
            <Text size="xs" className="mono">
              {(stats.buildMs / 1000).toFixed(2)} {t('units.sec')}
            </Text>
          </Group>
        </Stack>
      ) : (
        <Text size="xs" c="dimmed">
          {building ? t('model.building') : occtReady ? t('model.notBuilt') : t('model.waiting')}
        </Text>
      )}

      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          {t('status.mode')}: {mode.toUpperCase()}
          {dirty ? ` · ${t('model.dirty')}` : ''}
        </Text>
        <Button
          size="compact-xs"
          variant="light"
          leftSection={<IconRefresh size={13} />}
          loading={building}
          disabled={mode === '2d'}
          onClick={() => {
            void ensureModelBuilt(doc).catch(() => undefined);
          }}
        >
          {t('model.buildNow')}
        </Button>
      </Group>
      <div>
        <Group justify="space-between">
          <Text size="xs">{t('model.opacity')}</Text>
          <Text size="xs" c="dimmed" className="mono">
            {Math.round(modelOpacity * 100)}%
          </Text>
        </Group>
        <Slider
          size="xs"
          min={0.1}
          max={1}
          step={0.01}
          value={modelOpacity}
          onChange={setModelOpacity}
        />
      </div>
      <div>
        <Group justify="space-between">
          <Text size="xs">{t('model.explode')}</Text>
          <Text size="xs" c="dimmed" className="mono">
            {Math.round(explode * 100)}%
          </Text>
        </Group>
        <Slider size="xs" min={0} max={1} step={0.01} value={explode} onChange={setExplode} />
      </div>
      <div>
        <Text size="xs" mb={3}>
          {t('viewport.base')}
        </Text>
        <SegmentedControl
          size="xs"
          fullWidth
          value={baseDisplay}
          onChange={(value) => setBaseDisplay(value as 'solid' | 'ghost' | 'hidden')}
          data={[
            { value: 'solid', label: t('common.solid') },
            { value: 'ghost', label: t('common.ghost') },
            { value: 'hidden', label: t('common.hidden') },
          ]}
        />
      </div>
      <div>
        <Text size="xs" mb={3}>
          {t('viewport.frame')}
        </Text>
        <SegmentedControl
          size="xs"
          fullWidth
          value={frameDisplay}
          onChange={(value) => setFrameDisplay(value as 'solid' | 'ghost' | 'hidden')}
          data={[
            { value: 'solid', label: t('common.solid') },
            { value: 'ghost', label: t('common.ghost') },
            { value: 'hidden', label: t('common.hidden') },
          ]}
        />
      </div>
      <Checkbox
        size="xs"
        label={t('model.showEdges')}
        checked={showEdges}
        onChange={(event) => setShowEdges(event.currentTarget.checked)}
      />
    </SectionCard>
  );
}
