import { Fragment, useMemo } from 'react';
import { Box, Checkbox, Divider, Group, SegmentedControl, Text } from '@mantine/core';
import { IconRuler2 } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { Hint } from '../Hint';
import { useProjectStore } from '../../store/projectStore';
import { effectivePathColor, paletteOf } from '../../path/colors';
import { stripSegmentCounts } from '../../geometry/strips';
import { computeStripMetrics } from '../../path/strip';
import { isOutlinePath } from '../../path/route';
import { computeOutlineRuns } from '../../geometry/runs';
import type { TapeRouteMode } from '../../types/project';
import { PaletteEditor } from '../PaletteEditor';

export function TapeSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const setPalette = useProjectStore((state) => state.setPalette);
  const setAutoSplit = useProjectStore((state) => state.setAutoSplit);
  const setTapeRouteMode = useProjectStore((state) => state.setTapeRouteMode);
  const setTapeOutlineSize = useProjectStore((state) => state.setTapeOutlineSize);
  const tape = doc.tape;
  const channelWidth =
    doc.base.channelWidthMode === 'auto'
      ? tape.width + tape.channelClearance * 2
      : doc.base.channelWidth;
  const outlineRuns = useMemo(() => computeOutlineRuns(doc), [doc]);
  const outlineCount = doc.subpaths.filter((subpath) => isOutlinePath(doc, subpath)).length;
  const usage = useMemo(() => {
    const byColor = new Map<string, { length: number; waste: number; cuts: number }>();
    // Cuts are counted per tape piece: one per path, plus the pieces auto-split makes.
    const segments = stripSegmentCounts(
      doc.subpaths.filter((subpath) => !isOutlinePath(doc, subpath)),
      channelWidth,
      doc.stripAutoSplit,
    );
    doc.subpaths.forEach((subpath, index) => {
      if (subpath.kind === 'construction') return;
      const color = effectivePathColor(doc, subpath, index);
      const row = byColor.get(color) ?? { length: 0, waste: 0, cuts: 0 };
      if (isOutlinePath(doc, subpath)) {
        // Outline tape has no pitch: segments come from the resolved runs.
        for (const run of outlineRuns.runs) {
          if (run.pathId !== subpath.id) continue;
          row.length += run.length;
          row.cuts += 1;
        }
      } else {
        const metrics = computeStripMetrics(
          subpath,
          tape.cutPitch,
          subpath.seamOffset,
          tape.cutTolerance,
        );
        row.length += metrics.length;
        row.waste += metrics.waste;
        row.cuts += segments.get(subpath.id) ?? 1;
      }
      byColor.set(color, row);
    });
    const rows = [...byColor.entries()]
      .map(([color, row]) => ({
        color,
        ...row,
        power: (row.length / 1000) * tape.powerPerMeter,
      }))
      .sort((left, right) => right.length - left.length);
    const total = rows.reduce(
      (acc, row) => ({
        length: acc.length + row.length,
        waste: acc.waste + row.waste,
        cuts: acc.cuts + row.cuts,
        power: acc.power + row.power,
      }),
      { length: 0, waste: 0, cuts: 0, power: 0 },
    );
    return { rows, total };
  }, [doc, tape.cutPitch, tape.powerPerMeter, tape.cutTolerance, channelWidth, outlineRuns]);

  return (
    <SectionCard variant={variant} title={t('sections.tape')} icon={<IconRuler2 size={13} />} description={t('tape.hint')}>
      <Group grow gap="xs">
        <NumberField
          label={t('tape.width')}
          value={tape.width}
          min={2}
          max={80}
          step={0.5}
          precision={1}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.width = value;
            })
          }
        />
        <NumberField
          label={t('tape.height')}
          value={tape.height}
          min={1}
          max={50}
          step={0.5}
          precision={1}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.height = value;
            })
          }
        />
      </Group>
      <div>
        <Group gap={6} mb={4} wrap="nowrap">
          <Text size="xs" fw={500}>
            {t('tape.route')}
          </Text>
          <Hint text={t('tape.routeHint')} />
        </Group>
        <SegmentedControl
          size="xs"
          fullWidth
          value={tape.routeMode}
          onChange={(value) => setTapeRouteMode(value as TapeRouteMode)}
          data={[
            { value: 'center', label: t('tape.routeCenter') },
            { value: 'outline', label: t('tape.routeOutline') },
          ]}
        />
      </div>
      {tape.routeMode === 'outline' ? (
        <>
          <NumberField
            label={t('tape.outlineSize')}
            value={tape.outlineSize}
            min={0.5}
            max={200}
            step={0.5}
            precision={1}
            suffix=" mm"
            onChange={setTapeOutlineSize}
          />
          <Text size="xs" c="dimmed">
            {t('tape.outlineHint', { count: outlineCount })}
          </Text>
        </>
      ) : null}
      <Group grow gap="xs">
        <NumberField
          label={t('tape.cutPitch')}
          value={tape.cutPitch}
          min={1}
          max={500}
          step={1}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.cutPitch = value;
              if (draft.tape.snapTolerance > value / 2) draft.tape.snapTolerance = value / 2;
            })
          }
        />
        <NumberField
          label={t('tape.holeDiameter')}
          value={tape.holeDiameter}
          min={0}
          max={30}
          step={0.5}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.holeDiameter = value;
            })
          }
        />
      </Group>
      <Group grow gap="xs">
        <NumberField
          label={t('tape.clearance')}
          value={tape.channelClearance}
          min={0}
          max={3}
          step={0.05}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.channelClearance = value;
            })
          }
        />
        <NumberField
          label={
            <Group gap={4} wrap="nowrap">
              <Text size="xs">{t('tape.cutTolerance')}</Text>
              <Hint text={t('tape.cutToleranceHint')} />
            </Group>
          }
          value={tape.cutTolerance}
          min={0}
          max={5}
          step={0.1}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.cutTolerance = Math.max(0, value);
            })
          }
        />
      </Group>
      <Text size="xs" c="dimmed" className="mono">
        {t('base.channelWidth')}: {channelWidth.toFixed(2)} mm
      </Text>
      <Group grow gap="xs">
        <NumberField
          label={t('tape.voltage')}
          value={tape.voltage}
          min={1}
          max={240}
          step={1}
          precision={0}
          suffix=" V"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.voltage = Math.max(1, value);
            })
          }
        />
        <NumberField
          label={t('tape.powerPerMeter')}
          value={tape.powerPerMeter}
          min={0.1}
          max={60}
          step={0.5}
          precision={2}
          suffix=" W/m"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.powerPerMeter = Math.max(0.1, value);
            })
          }
        />
      </Group>
      <PaletteEditor palette={paletteOf(doc)} onChange={setPalette} />
      <Checkbox
        size="xs"
        label={t('path.autoSplit')}
        checked={doc.stripAutoSplit}
        onChange={(event) => setAutoSplit(event.currentTarget.checked)}
      />
      <div>
        <Text size="xs" mb={4}>
          {t('tape.defaultHoleMode')}
        </Text>
        <SegmentedControl
          size="xs"
          fullWidth
          value={tape.defaultHoleMode}
          onChange={(value) =>
            commit((draft) => {
              draft.tape.defaultHoleMode = value as 'both' | 'start';
            })
          }
          data={[
            { value: 'both', label: t('tape.holeBoth') },
            { value: 'start', label: t('tape.holeStart') },
          ]}
        />
      </div>
      <Box>
        <Group gap={6} wrap="nowrap" mb={4}>
          <Text size="xs" fw={500}>
            {t('tape.usage')}
          </Text>
          <Hint text={t('tape.usageHint')} />
        </Group>
        {usage.rows.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('tape.usageEmpty')}
          </Text>
        ) : (
          <Box
            className="mono"
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) repeat(3, max-content)',
              columnGap: 8,
              rowGap: 2,
              fontSize: 'var(--mantine-font-size-xs)',
              overflowX: 'auto',
            }}
          >
            <Text size="xs" c="dimmed">
              {t('tape.usageColor')}
            </Text>
            <Text size="xs" c="dimmed" ta="right">
              {t('tape.usageLength')}
            </Text>
            <Text size="xs" c="dimmed" ta="right">
              {t('tape.usageWaste')}
            </Text>
            <Text size="xs" c="dimmed" ta="right">
              {t('tape.usageCuts')}
            </Text>
            {usage.rows.map((row) => (
              <Fragment key={row.color}>
                <Group gap={4} wrap="nowrap" style={{ minWidth: 0 }}>
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 2,
                      background: row.color,
                      flex: '0 0 auto',
                    }}
                  />
                  <Text size="xs" className="mono" c="dimmed" truncate>
                    {row.color.toUpperCase()}
                  </Text>
                </Group>
                <Text size="xs" className="mono" ta="right">
                  {row.length.toFixed(0)} mm
                </Text>
                <Text
                  size="xs"
                  className="mono"
                  ta="right"
                  c={row.waste > 0.005 ? 'orange.4' : undefined}
                >
                  {row.waste.toFixed(1)}
                </Text>
                <Text size="xs" className="mono" ta="right">
                  {row.cuts}
                </Text>
              </Fragment>
            ))}
            <Divider style={{ gridColumn: '1 / -1' }} my={2} />
            <Text size="xs" fw={500}>
              {t('tape.usageTotal')}
            </Text>
            <Text size="xs" className="mono" fw={500} ta="right">
              {usage.total.length.toFixed(0)} mm
            </Text>
            <Text
              size="xs"
              className="mono"
              ta="right"
              c={usage.total.waste > 0.005 ? 'orange.4' : undefined}
            >
              {usage.total.waste.toFixed(1)}
            </Text>
            <Text size="xs" className="mono" ta="right">
              {usage.total.cuts}
            </Text>
            <Text size="xs" c="dimmed">
              {t('tape.usagePower')}
            </Text>
            <Text size="xs" className="mono" fw={500} ta="right" style={{ gridColumn: '2 / -1' }}>
              {usage.total.power.toFixed(1)} W · {(usage.total.power / tape.voltage).toFixed(2)} A
            </Text>
          </Box>
        )}
      </Box>
    </SectionCard>
  );
}
