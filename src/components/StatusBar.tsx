import { useMemo } from 'react';
import { Box, Group, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { useModelStore } from '../store/modelStore';
import { usePlanStore } from '../store/planStore';
import { computeStripMetrics } from '../path/strip';
import { isOutlinePath } from '../path/route';
import { pathTapeStats } from '../geometry/plan';
import { effectivePathIds } from '../path/groups';
import { formatDuration } from '../lib/format';

export function StatusBar() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const cursor = useUIStore((state) => state.cursor);
  const zoom = useUIStore((state) => state.zoom);
  const mode = useUIStore((state) => state.mode);
  const savedAt = useUIStore((state) => state.savedAt);
  const building = useModelStore((state) => state.building);
  const progress = useModelStore((state) => state.progress);
  const occtReady = useModelStore((state) => state.occtReady);
  const error = useModelStore((state) => state.error);
  const buildMs = useModelStore((state) => state.lastBuildMs);
  const plan = usePlanStore((state) => state.plan);

  // Tape length of the selected paths; with nothing selected, of the whole drawing.
  const length = useMemo(() => {
    const ids = effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds);
    const paths = doc.subpaths.filter(
      (sp) => sp.kind !== 'construction' && (ids.length === 0 || ids.includes(sp.id)),
    );
    return paths.reduce((sum, sp) => {
      const stats = pathTapeStats(plan, sp.id);
      if (stats.length > 0) return sum + stats.length;
      // No plan yet: the drawn length is the closest estimate.
      return sum + (isOutlinePath(doc, sp) ? 0 : computeStripMetrics(
        sp,
        doc.tape.cutPitch,
        sp.seamOffset,
        doc.tape.cutTolerance,
      ).length);
    }, 0);
  }, [doc, plan, selectedGroupIds, selectedPathIds]);
  const active = useMemo(() => {
    const selectedIds = effectivePathIds(
      doc.groups,
      doc.subpaths,
      selectedGroupIds,
      selectedPathIds,
    );
    const subpath = doc.subpaths.find((sp) => sp.id === selectedIds[0]);
    if (!subpath || subpath.kind === 'construction') return null;
    // Outline routing has no pitch, so there is no Δ to report for it.
    if (isOutlinePath(doc, subpath)) {
      const stats = pathTapeStats(plan, subpath.id);
      return { outline: true, length: stats.length } as const;
    }
    return computeStripMetrics(subpath, doc.tape.cutPitch, subpath.seamOffset, doc.tape.cutTolerance);
  }, [doc, plan, selectedGroupIds, selectedPathIds]);

  const dotColor = error
    ? 'var(--mantine-color-red-5)'
    : !occtReady || building
      ? 'var(--mantine-color-yellow-5)'
      : 'var(--mantine-color-teal-5)';

  return (
    <div className="statusbar">
      <Group gap={6} wrap="nowrap">
        <Box w={7} h={7} style={{ borderRadius: 999, background: dotColor }} />
        <Text size="xs" c="dimmed">
          {error
            ? t('model.failed')
            : !occtReady
              ? t('status.occtLoading')
              : building
                ? `${t('model.building')} ${Math.round(progress * 100)}%`
                : t('status.occtReady')}
        </Text>
        {!building && !error && buildMs ? (
          <Text size="xs" c="dimmed" className="mono">
            ·{' '}
            {formatDuration(buildMs, { sec: t('units.sec'), min: t('units.min') })}
          </Text>
        ) : null}
      </Group>
      <span className="sep" />
      <Text size="xs" c="dimmed" className="mono">
        {t('status.cursor')}: {cursor ? `${cursor.x.toFixed(2)}, ${cursor.y.toFixed(2)}` : '—'}{' '}
        {t('units.mm')}
      </Text>
      <span className="sep" />
      <Text size="xs" c="dimmed" className="mono">
        {t('status.totalLength')}: {length.toFixed(1)} {t('units.mm')}
      </Text>
      {active && !('outline' in active) ? (
        <>
          <span className="sep" />
          <Text size="xs" c={active.fits ? 'teal.4' : 'orange.4'} className="mono">
            {t('status.delta')}: {Math.abs(active.remainder) < 0.005 ? '0.00' : `${active.remainder > 0 ? '+' : ''}${active.remainder.toFixed(2)}`}{' '}
            {t('units.mm')}
          </Text>
        </>
      ) : null}
      <Box style={{ flex: 1 }} />
      <Text size="xs" c="dimmed" className="mono">
        {t('status.mode')}: {mode.toUpperCase()}
      </Text>
      <span className="sep" />
      <Text size="xs" c="dimmed" className="mono" visibleFrom="sm">
        {t('status.zoom')}: {zoom.toFixed(2)}
      </Text>
      <span className="sep" />
      {savedAt ? (
        <Text size="xs" c="dimmed" visibleFrom="sm">
          {t('status.saved')}
        </Text>
      ) : null}
    </div>
  );
}
