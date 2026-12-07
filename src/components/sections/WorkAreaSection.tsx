import {
  Checkbox,
  Group,
  Select,
  Stack,
  Text,
} from '@mantine/core';
import { IconRuler2 } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';

export function WorkAreaSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const showGuides = useUIStore((state) => state.show.guides);
  const toggleShow = useUIStore((state) => state.toggleShow);
  const area = doc.workArea;

  const setWidth = (value: number) => {
    commit((draft) => {
      const ratio = draft.workArea.height / draft.workArea.width || 0.75;
      draft.workArea.width = value;
      if (draft.workArea.lockAspect) draft.workArea.height = Math.round(value * ratio * 100) / 100;
    });
  };
  const setHeight = (value: number) => {
    commit((draft) => {
      const ratio = draft.workArea.width / draft.workArea.height || 1.5;
      draft.workArea.height = value;
      if (draft.workArea.lockAspect) draft.workArea.width = Math.round(value * ratio * 100) / 100;
    });
  };

  return (
    <SectionCard variant={variant} title={t('sections.workArea')} icon={<IconRuler2 size={13} />}>
      <Group grow gap="xs">
        <NumberField
          label={t('workArea.width')}
          value={area.width}
          min={10}
          max={20000}
          step={10}
          precision={1}
          suffix=" mm"
          onChange={setWidth}
        />
        <NumberField
          label={t('workArea.height')}
          value={area.height}
          min={10}
          max={20000}
          step={10}
          precision={1}
          suffix=" mm"
          onChange={setHeight}
        />
      </Group>
      <Checkbox
        size="xs"
        label={t('workArea.lockAspect')}
        checked={area.lockAspect}
        onChange={(event) =>
          commit((draft) => {
            draft.workArea.lockAspect = event.currentTarget.checked;
          })
        }
      />
      <Group grow gap="xs">
        <Select
          size="xs"
          label={t('workArea.gridStep')}
          value={String(area.gridStep)}
          onChange={(value) => {
            if (!value) return;
            commit((draft) => {
              draft.workArea.gridStep = Number(value);
            });
          }}
          data={[
            { value: '0.1', label: '0.1 mm' },
            { value: '0.5', label: '0.5 mm' },
            { value: '1', label: '1 mm' },
            { value: '5', label: '5 mm' },
            { value: '10', label: '10 mm' },
          ]}
          allowDeselect={false}
        />
        <Stack gap={2} justify="flex-end">
          <Checkbox
            size="xs"
            label={t('workArea.guides')}
            checked={showGuides}
            onChange={() => toggleShow('guides')}
            mb={6}
          />
        </Stack>
      </Group>
      <Text size="xs" c="dimmed" className="mono">
        {t('workArea.area', {
          w: area.width.toFixed(1),
          h: area.height.toFixed(1),
        })}
      </Text>
    </SectionCard>
  );
}
