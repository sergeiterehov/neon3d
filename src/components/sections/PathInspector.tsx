import { useMemo } from 'react';
import { Badge, Button, Checkbox, Group, Stack, Text, TextInput } from '@mantine/core';
import {
  IconFolder,
  IconHammer,
  IconLink,
  IconPalette,
  IconPolygon,
  IconRoute,
  IconVectorSpline,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { PaletteColorControl } from '../PaletteColorControl';
import { StripSection } from '../inspector/StripSection';
import { NodeSection } from '../inspector/NodeSection';
import { useProjectStore } from '../../store/projectStore';
import { usePlanStore } from '../../store/planStore';
import { effectivePathColor, inheritedPathColor, paletteOf } from '../../path/colors';
import { flattenSubpath } from '../../path/segments';
import { descendantPathIds, effectivePathIds } from '../../path/groups';
import { pathLabel } from '../../path/clones';
import { computeStripMetrics } from '../../path/strip';
import { isOutlinePath } from '../../path/route';
import { pathTapeStats } from '../../geometry/plan';

export function PathInspector({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const activeSubpathId = useProjectStore((state) => state.activeSubpathId);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const renamePath = useProjectStore((state) => state.renamePath);
  const renameGroup = useProjectStore((state) => state.renameGroup);
  const setPathColor = useProjectStore((state) => state.setPathColor);
  const mergeSelectedTape = useProjectStore((state) => state.mergeSelectedTape);
  const setGroupMergeTape = useProjectStore((state) => state.setGroupMergeTape);
  const plan = usePlanStore((state) => state.plan);

  const active =
    doc.subpaths.find((subpath) => subpath.id === activeSubpathId) ??
    doc.subpaths.find((subpath) => selectedPathIds.includes(subpath.id));
  const index = active ? doc.subpaths.findIndex((subpath) => subpath.id === active.id) : -1;

  const palette = useMemo(() => paletteOf(doc), [doc]);

  const selectedIds = useMemo(
    () => new Set(effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds)),
    [doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds],
  );
  const selectedPaths = useMemo(
    () => doc.subpaths.filter((subpath) => selectedIds.has(subpath.id)),
    [doc.subpaths, selectedIds],
  );
  const summary = useMemo(() => {
    if (selectedPaths.length < 2) return null;
    const strips = selectedPaths.filter((subpath) => subpath.kind !== 'construction');
    let outlinePaths = 0;
    const total = strips.reduce(
      (acc, subpath) => {
        if (isOutlinePath(doc, subpath)) {
          // Outline tape has no pitch: count its runs instead of sections.
          const stats = pathTapeStats(plan, subpath.id);
          outlinePaths += 1;
          acc.length += stats.length;
          acc.cuts += stats.count;
          return acc;
        }
        const metrics = computeStripMetrics(subpath, doc.tape.cutPitch, subpath.seamOffset, doc.tape.cutTolerance);
        acc.length += metrics.length;
        acc.sections += metrics.sections;
        acc.cuts += metrics.cutCount;
        acc.waste += metrics.waste;
        return acc;
      },
      { length: 0, sections: 0, cuts: 0, waste: 0 },
    );
    const colors = new Map<string, number>();
    for (const subpath of strips) {
      const index = doc.subpaths.findIndex((item) => item.id === subpath.id);
      const color = effectivePathColor(doc, subpath, index);
      colors.set(color, (colors.get(color) ?? 0) + 1);
    }
    const power = (total.length / 1000) * doc.tape.powerPerMeter;
    return {
      count: selectedPaths.length,
      strips: strips.length,
      ...total,
      power,
      colors,
      outlinePaths,
    };
  }, [selectedPaths, doc, plan]);

  // A group has its own name; do not fall back to its first child path.
  const group =
    selectedGroupIds.length === 1 && selectedPathIds.length === 0
      ? doc.groups.find((item) => item.id === selectedGroupIds[0])
      : undefined;
  const groupPaths = group
    ? descendantPathIds(doc.groups, doc.subpaths, group.id).length
    : 0;
  const groupCard = group ? (
    <SectionCard variant={variant} title={t('sections.group')}>
      <TextInput
        key={group.id}
        size="xs"
        label={t('path.groupNameLabel')}
        defaultValue={group.name}
        onBlur={(event) => {
          if (event.currentTarget.value.trim() !== group.name) {
            renameGroup(group.id, event.currentTarget.value);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            renameGroup(group.id, event.currentTarget.value);
            event.currentTarget.blur();
          }
        }}
      />
      <Group gap={6} wrap="nowrap">
        <IconFolder size={13} />
        <Text size="xs" c="dimmed">
          {t('path.groupPaths', { count: groupPaths })}
        </Text>
      </Group>
      <Checkbox
        size="xs"
        label={t('path.mergeTape')}
        checked={!!group.mergeTape}
        onChange={(event) => setGroupMergeTape(group.id, event.currentTarget.checked)}
      />
    </SectionCard>
  ) : null;

  if (group) {
    return (
      <Stack gap="md">
        {groupCard}
        <StripSection variant={variant === 'card' ? 'card' : 'sub'} />
      </Stack>
    );
  }

  if (!active) {
    return (
      <SectionCard variant={variant} title={t('sections.path')}>
        <Text size="xs" c="dimmed">
          {t('path.selectHint')}
        </Text>
      </SectionCard>
    );
  }

  const length = flattenSubpath(active).length;
  const subVariant: SectionVariant = variant === 'card' ? 'card' : 'sub';
  const icon = active.cloneOf ? (
    <IconLink size={13} />
  ) : active.kind === 'construction' ? (
    <IconHammer size={13} />
  ) : active.closed ? (
    <IconPolygon size={13} />
  ) : (
    <IconVectorSpline size={13} />
  );

  return (
    <Stack gap="md">
      {summary ? (
        <SectionCard
          variant={variant}
          title={t('path.summary', { count: summary.count })}
          icon={<IconRoute size={13} />}
          description={t('path.summaryHint')}
        >
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {t('path.summaryLength')}
            </Text>
            <Text size="xs" className="mono">
              {summary.length.toFixed(1)} mm
            </Text>
          </Group>
          {summary.sections > 0 ? (
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                {t('path.summarySections')}
              </Text>
              <Text size="xs" className="mono">
                {summary.sections} × {doc.tape.cutPitch.toFixed(2)} mm
              </Text>
            </Group>
          ) : null}
          {summary.outlinePaths > 0 ? (
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                {t('strip.segments')}
              </Text>
              <Text size="xs" className="mono">
                {summary.cuts}
              </Text>
            </Group>
          ) : null}
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {t('path.summaryCuts')}
            </Text>
            <Text size="xs" className="mono">
              {summary.cuts}
            </Text>
          </Group>
          {summary.waste > 0.005 ? (
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                {t('path.summaryWaste')}
              </Text>
              <Text size="xs" className="mono" c="orange.4">
                {summary.waste.toFixed(1)} mm
              </Text>
            </Group>
          ) : null}
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {t('path.summaryPower')}
            </Text>
            <Text size="xs" className="mono">
              {(summary.power / doc.tape.voltage).toFixed(2)} A · {summary.power.toFixed(1)} W
            </Text>
          </Group>
          <Button
            size="compact-xs"
            variant="light"
            leftSection={<IconRoute size={13} />}
            onClick={() => mergeSelectedTape()}
          >
            {t('path.mergeTape')}
          </Button>
          <Group gap={6} wrap="nowrap">
            <IconPalette size={13} />
            <Text size="xs" c="dimmed">
              {t('path.summaryColors')}
            </Text>
            <Group gap={4}>
              {[...summary.colors.entries()].map(([color, count]) => (
                <Badge
                  key={color}
                  size="xs"
                  variant="light"
                  styles={{ root: { backgroundColor: `${color}22`, color } }}
                >
                  {count}
                </Badge>
              ))}
            </Group>
          </Group>
        </SectionCard>
      ) : null}
      <SectionCard variant={variant} title={t('sections.path')}>
        <TextInput
          key={active.id}
          size="xs"
          label={t('path.nameLabel')}
          defaultValue={active.name ?? ''}
          placeholder={pathLabel(doc.subpaths, active, t('path.defaultName'))}
          onBlur={(event) => {
            if (event.currentTarget.value.trim() !== (active.name ?? '')) {
              renamePath(active.id, event.currentTarget.value);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              renamePath(active.id, event.currentTarget.value);
              event.currentTarget.blur();
            }
          }}
        />
        <Group justify="space-between" wrap="nowrap">
          <Group gap={6} wrap="nowrap">
            {icon}
            <Text size="xs" c="dimmed">
              {active.cloneOf
                ? t('path.cloneBadge')
                : active.kind === 'construction'
                  ? t('path.construction')
                  : active.closed
                    ? t('path.closed')
                    : t('path.open')}{' '}
              · {length.toFixed(1)} mm
            </Text>
          </Group>
          {active.kind === 'construction' ? null : (
            <PaletteColorControl
              color={active.color}
              inherited={inheritedPathColor(doc, active)}
              effective={effectivePathColor(doc, active, index)}
              palette={palette}
              clone={!!active.cloneOf}
              onChange={(color) => setPathColor(active.id, color)}
            />
          )}
        </Group>
      </SectionCard>
      <StripSection variant={subVariant} />
      <NodeSection variant={subVariant} />
    </Stack>
  );
}
