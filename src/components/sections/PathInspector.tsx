import { useMemo } from 'react';
import { Group, Text, TextInput } from '@mantine/core';
import { IconCircleDot, IconLink, IconRoute } from '@tabler/icons-react';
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
      <SectionCard variant={variant} title={t('sections.path')} icon={<IconRoute size={13} />}>
        <Text size="xs" c="dimmed">
          {t('path.selectHint')}
        </Text>
      </SectionCard>
    );
  }

  const length = flattenSubpath(active).length;

  return (
    <>
      <SectionCard variant={variant} title={t('sections.path')} icon={<IconRoute size={13} />}>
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
            {active.closed ? <IconCircleDot size={13} /> : <IconRoute size={13} />}
            <Text size="xs" c="dimmed">
              {active.closed ? t('path.closed') : t('path.open')} · {length.toFixed(1)} mm
            </Text>
            {active.cloneOf ? <IconLink size={13} /> : null}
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
      <StripSection />
      <NodeSection />
    </>
  );
}
