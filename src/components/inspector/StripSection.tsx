import { useMemo, useRef } from 'react';
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Slider,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconCut, IconMagnet, IconRulerMeasure } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { StripRuler } from '../StripRuler';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';
import { usePlanStore } from '../../store/planStore';
import { computeStripMetrics, modulo } from '../../path/strip';
import { effectivePathIds } from '../../path/groups';
import { isOutlinePath, pathOutlineSize } from '../../path/route';
import { pathTapeStats } from '../../geometry/plan';
import { NumberField } from '../NumberField';
import { Hint } from '../Hint';
import type { TapeRouteMode } from '../../types/project';

function signed(value: number): string {
  if (Math.abs(value) < 0.005) return '0.00';
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
}

export function StripSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const selectPath = useProjectStore((state) => state.selectPath);
  const commit = useProjectStore((state) => state.commit);
  const beginHistory = useProjectStore((state) => state.beginHistory);
  const mutate = useProjectStore((state) => state.mutate);
  const fitSubpathToPitch = useProjectStore((state) => state.fitSubpathToPitch);
  const applyMagnet = useProjectStore((state) => state.applyMagnet);
  const setHoleMode = useProjectStore((state) => state.setHoleMode);
  const setPathRouteMode = useProjectStore((state) => state.setPathRouteMode);
  const setPathOutlineSize = useProjectStore((state) => state.setPathOutlineSize);
  const magnet = useUIStore((state) => state.magnet);
  const setMagnet = useUIStore((state) => state.setMagnet);
  const seamHistory = useRef(false);

  const selectedSet = useMemo(
    () => new Set(effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds)),
    [doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds],
  );
  const selectedPaths = useMemo(
    () => doc.subpaths.filter((subpath) => selectedSet.has(subpath.id)),
    [doc.subpaths, selectedSet],
  );
  const plan = usePlanStore((state) => state.plan);
  const metrics = useMemo(
    () =>
      new Map(
        doc.subpaths.map((subpath) => [
          subpath.id,
          computeStripMetrics(subpath, doc.tape.cutPitch, subpath.seamOffset, doc.tape.cutTolerance),
        ]),
      ),
    [doc.subpaths, doc.tape.cutPitch, doc.tape.cutTolerance],
  );

  const fitEnd = (subpathId: string, nodeIndex: number) => {
    const fitted = applyMagnet(subpathId, nodeIndex, doc.tape.cutPitch, doc.tape.snapTolerance);
    if (fitted) {
      notifications.show({ message: t('strip.fitted'), color: 'teal' });
    } else {
      notifications.show({ message: t('strip.cannotFit'), color: 'orange' });
    }
  };

  return (
    <SectionCard
      variant={variant}
      title={t('sections.strip')}
      icon={<IconRulerMeasure size={13} />}
      description={t('tape.hint')}
      actions={
        <Tooltip label={t('viewport.magnet')} withArrow>
          <ActionIcon
            size="sm"
            variant={magnet ? 'light' : 'subtle'}
            color={magnet ? 'teal' : 'gray'}
            aria-label={t('viewport.magnet')}
            aria-pressed={magnet}
            onClick={() => setMagnet(!magnet)}
          >
            <IconMagnet size={14} />
          </ActionIcon>
        </Tooltip>
      }
    >
      <Group grow gap="xs">
        <NumberInput
          size="xs"
          label={t('strip.snapTolerance')}
          value={doc.tape.snapTolerance}
          onChange={(value) => {
            const next = typeof value === 'number' ? value : Number.parseFloat(String(value));
            if (!Number.isFinite(next)) return;
            commit((draft) => {
              draft.tape.snapTolerance = Math.max(0.05, Math.min(draft.tape.cutPitch / 2, next));
            });
          }}
          min={0.05}
          max={doc.tape.cutPitch / 2}
          step={0.1}
          decimalScale={2}
          suffix=" mm"
        />
        <div>
          <Text size="xs" c="dimmed">
            {t('strip.pitch')}
          </Text>
          <Text size="sm" className="mono">
            {doc.tape.cutPitch.toFixed(2)} mm
          </Text>
        </div>
      </Group>

      {doc.subpaths.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('strip.noPaths')}
        </Text>
      ) : selectedPaths.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('strip.noSelection')}
        </Text>
      ) : null}

      <Stack gap="xs">
        {selectedPaths.map((subpath) => {
          const strip = metrics.get(subpath.id);
          if (!strip) return null;
          const index = doc.subpaths.findIndex((item) => item.id === subpath.id);
          const outline = isOutlinePath(doc, subpath);
          const stats = pathTapeStats(plan, subpath.id);
          const tone = outline || strip.fits ? 'teal' : 'orange';
          const maxSeam = Math.max(strip.length, 1);
          const seamValue = modulo(subpath.seamOffset, maxSeam);
          return (
            <Paper
              key={subpath.id}
              p={7}
              radius="sm"
              onClick={(event) => selectPath(subpath.id, event.shiftKey)}
              style={{ cursor: 'pointer' }}
            >
              <Stack gap={5}>
                <Group justify="space-between" wrap="nowrap">
                  <Group gap={6} wrap="nowrap">
                    <Badge size="xs" variant="light" color="teal">
                      {index + 1}
                    </Badge>
                    <Text size="xs" fw={500}>
                      {subpath.closed ? t('path.closed') : t('path.open')}
                    </Text>
                    {subpath.cloneOf ? (
                      <>
                        <Badge size="xs" variant="light" color="violet">
                          {t('path.cloneBadge')}
                        </Badge>
                        <Hint text={t('path.cloneHint')} />
                      </>
                    ) : null}
                  </Group>
                  {subpath.kind === 'construction' ? (
                    <Group gap={4} wrap="nowrap">
                      <Badge size="xs" variant="light" color="gray">
                        {t('path.construction')}
                      </Badge>
                      <Hint text={t('path.constructionHint')} />
                    </Group>
                  ) : outline ? (
                    <Badge size="xs" variant="light" color="teal">
                      {t('tape.routeOutline')}
                    </Badge>
                  ) : (
                    <Badge size="xs" variant="light" color={tone}>
                      {strip.fits
                        ? t('strip.match')
                        : `${t('strip.remainder')} ${signed(strip.remainder)}`}
                    </Badge>
                  )}
                </Group>

                <Group justify="space-between">
                  <Text size="xs" c="dimmed">
                    {t('strip.length')}
                  </Text>
                  <Text size="xs" className="mono">
                    {(outline ? stats.length : strip.length).toFixed(2)} mm
                  </Text>
                </Group>
                {subpath.kind === 'construction' ? null : (
                  <div onClick={(event) => event.stopPropagation()}>
                    <Text size="xs" mb={3}>
                      {t('strip.route')}
                    </Text>
                    <SegmentedControl
                      size="xs"
                      fullWidth
                      disabled={!!subpath.cloneOf}
                      value={subpath.routeMode ?? 'inherit'}
                      onChange={(value) =>
                        setPathRouteMode(
                          subpath.id,
                          value === 'inherit' ? null : (value as TapeRouteMode),
                        )
                      }
                      data={[
                        { value: 'inherit', label: t('strip.routeInherit') },
                        { value: 'center', label: t('tape.routeCenter') },
                        { value: 'outline', label: t('tape.routeOutline') },
                      ]}
                    />
                    {outline ? (
                      <div style={{ marginTop: 4 }}>
                        <NumberField
                          label={t('strip.outlineSize')}
                          value={pathOutlineSize(doc, subpath)}
                          min={0.5}
                          max={200}
                          step={0.5}
                          precision={1}
                          suffix=" mm"
                          onChange={(value) => setPathOutlineSize(subpath.id, value)}
                        />
                      </div>
                    ) : null}
                  </div>
                )}
                {subpath.kind === 'construction' ? null : outline ? (
                  <Group justify="space-between">
                    <Group gap={4} wrap="nowrap">
                      <Text size="xs" c="dimmed">
                        {t('strip.segments')}
                      </Text>
                      <Hint text={t('strip.outlineNoPitch')} />
                    </Group>
                    <Text size="xs" className="mono">
                      {stats.count}
                    </Text>
                  </Group>
                ) : (
                  <>
                <Group justify="space-between">
                  <Text size="xs" c="dimmed">
                    {t('strip.sections')}
                  </Text>
                  <Text size="xs" className="mono">
                    {strip.sections} × {strip.pitch.toFixed(2)} mm
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text size="xs" c="dimmed">
                    {t('strip.target')}
                  </Text>
                  <Text size="xs" className="mono">
                    {strip.targetLength.toFixed(2)} mm
                  </Text>
                </Group>
                {strip.waste > 0.005 ? (
                  <Group justify="space-between">
                    <Text size="xs" c="dimmed">
                      {t('strip.waste')}
                    </Text>
                    <Text size="xs" className="mono" c="orange.4">
                      {strip.waste.toFixed(2)} mm
                    </Text>
                  </Group>
                ) : null}

                <StripRuler metrics={strip} />

                {subpath.cloneOf ? null : (
                  <>
                {subpath.closed && !outline ? (
                  <div onClick={(event) => event.stopPropagation()}>
                    <Group justify="space-between">
                      <Text size="xs">{t('strip.seamOffset')}</Text>
                      <Text size="xs" c="dimmed" className="mono">
                        {seamValue.toFixed(1)} mm
                      </Text>
                    </Group>
                    <Slider
                      size="xs"
                      min={0}
                      max={maxSeam}
                      step={0.5}
                      value={seamValue}
                      onChange={(value) => {
                        if (!seamHistory.current) {
                          beginHistory();
                          seamHistory.current = true;
                        }
                        mutate((draft) => {
                          const target = draft.subpaths.find((sp) => sp.id === subpath.id);
                          if (target) target.seamOffset = value;
                        });
                      }}
                      onChangeEnd={() => {
                        seamHistory.current = false;
                      }}
                      disabled={strip.length < 1}
                    />
                  </div>
                ) : (
                  <div onClick={(event) => event.stopPropagation()}>
                    <Text size="xs" mb={3}>
                      {t('strip.holeMode')}
                    </Text>
                    <SegmentedControl
                      size="xs"
                      fullWidth
                      value={subpath.holeMode ?? (doc.tape.defaultHoleMode === 'both' ? 'both' : 'start')}
                      onChange={(value) =>
                        setHoleMode(subpath.id, value as 'start' | 'end' | 'both')
                      }
                      data={[
                        { value: 'start', label: t('strip.holeStart') },
                        { value: 'end', label: t('strip.holeEnd') },
                        { value: 'both', label: t('strip.holeBoth') },
                      ]}
                    />
                  </div>
                )}

                {outline ? null : (
                <Group grow gap={4}>
                  <Button
                    size="compact-xs"
                    variant="light"
                    leftSection={<IconCut size={12} />}
                    onClick={(event) => {
                      event.stopPropagation();
                      fitSubpathToPitch(subpath.id, doc.tape.cutPitch);
                    }}
                  >
                    {t('strip.fitScale')}
                  </Button>
                  <Button
                    size="compact-xs"
                    variant="light"
                    disabled={subpath.closed || subpath.nodes.length < 2}
                    onClick={(event) => {
                      event.stopPropagation();
                      fitEnd(subpath.id, subpath.nodes.length - 1);
                    }}
                  >
                    {t('strip.fitEnd')}
                  </Button>
                </Group>
                )}
                  </>
                )}
                  </>
                )}
              </Stack>
            </Paper>
          );
        })}
      </Stack>
    </SectionCard>
  );
}
