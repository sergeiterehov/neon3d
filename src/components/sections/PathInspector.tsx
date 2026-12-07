import { useMemo } from 'react';
import { Group, Stack, Text, TextInput } from '@mantine/core';
import {
  IconHammer,
  IconLink,
  IconPolygon,
  IconVectorSpline,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { PaletteColorControl } from '../PaletteColorControl';
import { StripSection } from '../inspector/StripSection';
import { NodeSection } from '../inspector/NodeSection';
import { useProjectStore } from '../../store/projectStore';
import { effectivePathColor, inheritedPathColor, paletteOf } from '../../path/colors';
import { flattenSubpath } from '../../path/segments';

export function PathInspector({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const activeSubpathId = useProjectStore((state) => state.activeSubpathId);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const renamePath = useProjectStore((state) => state.renamePath);
  const setPathColor = useProjectStore((state) => state.setPathColor);

  const active =
    doc.subpaths.find((subpath) => subpath.id === activeSubpathId) ??
    doc.subpaths.find((subpath) => selectedPathIds.includes(subpath.id));
  const index = active ? doc.subpaths.findIndex((subpath) => subpath.id === active.id) : -1;

  const palette = useMemo(() => paletteOf(doc), [doc]);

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
      <SectionCard variant={variant} title={t('sections.path')}>
        <TextInput
          key={active.id}
          size="xs"
          label={t('path.nameLabel')}
          defaultValue={active.name ?? ''}
          placeholder={`${t('path.defaultName')} ${index + 1}`}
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
