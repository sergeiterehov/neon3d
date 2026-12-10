import { Group, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { SectionVariant } from '../SectionCard';
import { PaletteColorControl } from '../PaletteColorControl';
import { NodeSection } from '../inspector/NodeSection';
import { useProjectStore } from '../../store/projectStore';
import { effectivePathColor, paletteOf } from '../../path/colors';
import { effectivePathIds } from '../../path/groups';
import { pathLabel } from '../../path/clones';
import { isOutlinePath } from '../../path/route';
import { NumberField } from '../NumberField';
import type { Subpath, TapeRouteMode } from '../../types/project';

const MIXED_COLOR = 'var(--mantine-color-dark-4)';

/** Shared value of a setting across the selection, or null when they differ. */
function common<T>(values: T[]): T | null {
  if (values.length === 0) return null;
  return values.every((value) => value === values[0]) ? values[0] : null;
}

/** Common number, with the range shown as a placeholder while paths disagree. */
function numberRange(values: number[]): string | undefined {
  if (values.length === 0) return undefined;
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? String(Math.round(min * 10) / 10) : `${Math.round(min * 10) / 10}–${Math.round(max * 10) / 10}`;
}

export function PathInspector({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const renamePath = useProjectStore((state) => state.renamePath);
  const renameGroup = useProjectStore((state) => state.renameGroup);
  const setPathsColor = useProjectStore((state) => state.setPathsColor);
  const setPathsRouteMode = useProjectStore((state) => state.setPathsRouteMode);
  const setPathsOutlineSize = useProjectStore((state) => state.setPathsOutlineSize);
  const selection = useProjectStore((state) => state.selection);
  const palette = paletteOf(doc);

  const ids = effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds);
  const paths = doc.subpaths.filter((subpath) => ids.includes(subpath.id));
  const stripPaths = paths.filter((subpath) => subpath.kind !== 'construction');
  const single: Subpath | null = paths.length === 1 ? paths[0] : null;
  const group =
    selectedGroupIds.length === 1 && selectedPathIds.length === 0
      ? doc.groups.find((item) => item.id === selectedGroupIds[0])
      : undefined;

  if (paths.length === 0 && !group) {
    return (
      <Text size="xs" c="dimmed">
        {t('path.selectHint')}
      </Text>
    );
  }

  const routeModes = stripPaths.map((subpath) => subpath.routeMode ?? 'inherit');
  const routeMode = common(routeModes) ?? '';
  const outlineSizes = stripPaths
    .filter((subpath) => isOutlinePath(doc, subpath))
    .map((subpath) => subpath.outlineSize ?? doc.tape.outlineSize);
  const outlineMixed = outlineSizes.length > 0 && new Set(outlineSizes).size > 1;
  const colorIds = stripPaths.map((subpath) => subpath.colorId ?? null);
  const colorsMixed = new Set(colorIds).size > 1;
  const colorId = colorsMixed ? undefined : colorIds[0] ?? undefined;
  const effectiveColor =
    colorsMixed || stripPaths.length === 0 ? MIXED_COLOR : effectivePathColor(doc, stripPaths[0]);

  return (
    <Stack gap="md">
      <Stack gap="xs">
        {single ? (
          <Group gap="xs" wrap="nowrap" align="center">
            <TextInput
              key={single.id}
              size="xs"
              style={{ flex: 1 }}
              aria-label={t('path.nameLabel')}
              placeholder={pathLabel(doc.subpaths, single, t('path.defaultName'))}
              defaultValue={single.name ?? ''}
              onBlur={(event) => {
                if (event.currentTarget.value.trim() !== (single.name ?? '')) {
                  renamePath(single.id, event.currentTarget.value);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  renamePath(single.id, event.currentTarget.value);
                  event.currentTarget.blur();
                }
              }}
            />
            {single.kind === 'construction' ? null : (
              <PaletteColorControl
                colorId={single.colorId}
                effective={effectivePathColor(doc, single)}
                palette={palette}
                clone={!!single.cloneOf}
                onChange={(next) => setPathsColor([single.id], next)}
              />
            )}
          </Group>
        ) : group ? (
          <Group gap="xs" wrap="nowrap" align="center">
            <TextInput
              key={group.id}
              size="xs"
              style={{ flex: 1 }}
              aria-label={t('sections.group')}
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
            {stripPaths.length > 0 ? (
              <PaletteColorControl
                colorId={colorId ?? undefined}
                effective={effectiveColor}
                palette={palette}
                clone={false}
                onChange={(next) => setPathsColor(ids, next)}
              />
            ) : null}
          </Group>
        ) : (
          <Group justify="space-between" wrap="nowrap">
            <Text size="xs" c="dimmed">
              {t('path.summary', { count: paths.length })}
            </Text>
            {stripPaths.length > 0 ? (
              <PaletteColorControl
                colorId={colorId ?? undefined}
                effective={effectiveColor}
                palette={palette}
                clone={false}
                onChange={(next) => setPathsColor(ids, next)}
              />
            ) : null}
          </Group>
        )}

        {stripPaths.length > 0 ? (
          <>
            <SegmentedControl
              size="xs"
              fullWidth
              value={routeMode}
              onChange={(value) =>
                setPathsRouteMode(
                  ids,
                  value === 'inherit' ? null : (value as TapeRouteMode),
                )
              }
              data={[
                { value: 'inherit', label: t('strip.routeInherit') },
                { value: 'center', label: t('tape.routeCenter') },
                { value: 'outline', label: t('tape.routeOutline') },
              ]}
            />
            {outlineSizes.length > 0 ? (
              <NumberField
                label={t('strip.outlineSize')}
                value={outlineMixed ? undefined : outlineSizes[0]}
                placeholder={numberRange(outlineSizes)}
                min={0.5}
                max={200}
                step={0.5}
                precision={1}
                suffix=" mm"
                onChange={(value) => setPathsOutlineSize(ids, value)}
                onClear={() => setPathsOutlineSize(ids, null)}
              />
            ) : null}
          </>
        ) : null}
      </Stack>
      {single && selection?.subpathId === single.id ? (
        <NodeSection variant={variant === 'card' ? 'card' : 'sub'} />
      ) : null}
    </Stack>
  );
}
