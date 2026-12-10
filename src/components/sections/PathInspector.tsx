import { SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { PaletteColorControl } from '../PaletteColorControl';
import { NodeSection } from '../inspector/NodeSection';
import { useProjectStore } from '../../store/projectStore';
import { effectivePathColor, paletteOf } from '../../path/colors';
import { effectivePathIds } from '../../path/groups';
import { pathLabel } from '../../path/clones';
import { isOutlinePath } from '../../path/route';
import { NumberField } from '../NumberField';
import { FieldLabel } from '../Hint';
import type { ConstructionMode, Subpath, TapeRouteMode } from '../../types/project';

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
  const setPathsConstructionMode = useProjectStore((state) => state.setPathsConstructionMode);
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

  // Clones mirror their source, so they expose the display name and colour only.
  const editablePaths = stripPaths.filter((subpath) => !subpath.cloneOf);
  const editableIds = editablePaths.map((subpath) => subpath.id);
  const editableRouteModes = editablePaths.map((subpath) => subpath.routeMode ?? 'inherit');
  const editableRouteMode = common(editableRouteModes) ?? '';
  const editableOutlineSizes = editablePaths
    .filter((subpath) => isOutlinePath(doc, subpath))
    .map((subpath) => subpath.outlineSize ?? doc.tape.outlineSize);
  const editableOutlineMixed =
    editableOutlineSizes.length > 0 && new Set(editableOutlineSizes).size > 1;
  // A construction line chooses how it shapes the base; clones mirror their source.
  const constructionPaths = paths.filter(
    (subpath) => subpath.kind === 'construction' && !subpath.cloneOf,
  );
  const constructionModes = constructionPaths.map(
    (subpath) => subpath.constructionMode ?? 'base',
  );
  const constructionMode = common(constructionModes);
  const constructionIds = constructionPaths.map((subpath) => subpath.id);
  const constructionModeHint: Record<ConstructionMode, string> = {
    base: t('path.constructionModeBaseHint'),
    fill: t('path.constructionModeFillHint'),
    none: t('path.constructionModeNoneHint'),
  };
  const colorIds = stripPaths.map((subpath) => subpath.colorId ?? null);
  const colorsMixed = new Set(colorIds).size > 1;
  const colorId = colorsMixed ? undefined : colorIds[0] ?? undefined;
  const effectiveColor =
    colorsMixed || stripPaths.length === 0 ? MIXED_COLOR : effectivePathColor(doc, stripPaths[0]);

  const colourControl =
    stripPaths.length === 0 ? null : (
      <PaletteColorControl
        colorId={colorId}
        effective={effectiveColor}
        palette={palette}
        clone={!!single?.cloneOf}
        onChange={(next) => setPathsColor(single ? [single.id] : ids, next)}
      />
    );

  return (
    <Stack gap="md">
      <SectionCard
        variant={variant}
        title={group ? t('sections.group') : t('sections.path')}
        actions={colourControl}
      >
        {single || group ? (
          <TextInput
            key={single?.id ?? group?.id}
            size="xs"
            label={single ? t('path.nameLabel') : t('path.groupNameLabel')}
            placeholder={
              single ? pathLabel(doc.subpaths, single, t('path.defaultName')) : undefined
            }
            defaultValue={single ? single.name ?? '' : group?.name ?? ''}
            onBlur={(event) => {
              const value = event.currentTarget.value;
              if (!value.trim()) return;
              if (single) {
                if (value.trim() !== (single.name ?? '')) renamePath(single.id, value);
              } else if (group && value.trim() !== group.name) {
                renameGroup(group.id, value);
              }
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              const value = event.currentTarget.value;
              if (single) renamePath(single.id, value);
              else if (group) renameGroup(group.id, value);
              event.currentTarget.blur();
            }}
          />
        ) : (
          <Text size="xs" c="dimmed">
            {t('path.summary', { count: paths.length })}
          </Text>
        )}
        {editablePaths.length > 0 ? (
          <div>
            <FieldLabel mb={4}>{t('tape.route')}</FieldLabel>
            <SegmentedControl
              size="xs"
              fullWidth
              value={editableRouteMode}
              onChange={(value) =>
                setPathsRouteMode(editableIds, value === 'inherit' ? null : (value as TapeRouteMode))
              }
              data={[
                { value: 'inherit', label: t('strip.routeInherit') },
                { value: 'center', label: t('tape.routeCenter') },
                { value: 'outline', label: t('tape.routeOutline') },
              ]}
            />
          </div>
        ) : null}
        {editableOutlineSizes.length > 0 ? (
          <NumberField
            label={t('strip.outlineSize')}
            value={editableOutlineMixed ? undefined : editableOutlineSizes[0]}
            placeholder={numberRange(editableOutlineSizes)}
            min={0.5}
            max={200}
            step={0.5}
            precision={1}
            suffix=" mm"
            onChange={(value) => setPathsOutlineSize(editableIds, value)}
            onClear={() => setPathsOutlineSize(editableIds, null)}
          />
        ) : null}
        {constructionPaths.length > 0 ? (
          <div>
            <FieldLabel mb={4}>{t('path.constructionMode')}</FieldLabel>
            <SegmentedControl
              size="xs"
              fullWidth
              value={constructionMode ?? ''}
              onChange={(value) =>
                setPathsConstructionMode(constructionIds, value as ConstructionMode)
              }
              data={[
                { value: 'base', label: t('path.constructionModeBase') },
                { value: 'fill', label: t('path.constructionModeFill') },
                { value: 'none', label: t('path.constructionModeNone') },
              ]}
            />
            <Text size="xs" c="dimmed" mt={6}>
              {constructionMode
                ? constructionModeHint[constructionMode]
                : t('path.constructionModeBaseHint')}
            </Text>
          </div>
        ) : null}
      </SectionCard>
      {single && !single.cloneOf && selection?.subpathId === single.id ? (
        <NodeSection variant={variant === 'card' ? 'card' : 'sub'} />
      ) : null}
    </Stack>
  );
}
