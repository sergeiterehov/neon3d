import { Fragment, useMemo } from 'react';
import { Box, Divider, Group, Text } from '@mantine/core';
import { IconRulerMeasure } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { useProjectStore } from '../../store/projectStore';
import { usePlanStore } from '../../store/planStore';
import { effectivePathColor } from '../../path/colors';
import { computeStripMetrics } from '../../path/strip';
import { isOutlinePath } from '../../path/route';

/** Tape consumption per colour: what to buy, what is wasted, how many pieces. */
export function TapeUsageSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const tape = doc.tape;
  const pathStats = usePlanStore((state) => state.plan?.pathStats);

  const usage = useMemo(() => {
    const byColor = new Map<string, { length: number; waste: number; cuts: number }>();
    doc.subpaths.forEach((subpath, index) => {
      if (subpath.kind === 'construction') return;
      const color = effectivePathColor(doc, subpath, index);
      const row = byColor.get(color) ?? { length: 0, waste: 0, cuts: 0 };
      // Tape length and the number of pieces come from the resolved runs: the
      // tape is cut wherever a higher one crosses it.
      const tapeStats = pathStats?.[subpath.id];
      row.length += tapeStats?.length ?? 0;
      row.cuts += tapeStats?.runs ?? 0;
      if (!isOutlinePath(doc, subpath)) {
        const metrics = computeStripMetrics(
          subpath,
          tape.cutPitch,
          subpath.seamOffset,
          tape.cutTolerance,
        );
        row.waste += metrics.waste;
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
  }, [doc, tape.cutPitch, tape.powerPerMeter, tape.cutTolerance, pathStats]);

  return (
    <SectionCard
      variant={variant}
      title={t('tape.usage')}
      icon={<IconRulerMeasure size={13} />}
      description={t('tape.usageHint')}
    >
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
    </SectionCard>
  );
}
