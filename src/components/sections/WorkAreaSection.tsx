import { Checkbox, Group, Select, Text } from '@mantine/core';
import { IconRuler2 } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { Hint } from '../Hint';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';

export function WorkAreaSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const showGuides = useUIStore((state) => state.show.guides);
  const toggleShow = useUIStore((state) => state.toggleShow);
  const area = doc.workArea;

  const setWorkAreaSize = useProjectStore((state) => state.setWorkAreaSize);
  const setWorkAreaScaleModel = useProjectStore((state) => state.setWorkAreaScaleModel);

  const setWidth = (value: number) => setWorkAreaSize({ width: value });
  const setHeight = (value: number) => setWorkAreaSize({ height: value });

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
      <Group gap={4} wrap="nowrap">
        <Checkbox
          size="xs"
          label={t('workArea.scaleModel')}
          checked={area.scaleModel}
          onChange={(event) => setWorkAreaScaleModel(event.currentTarget.checked)}
        />
        <Hint text={t('workArea.scaleModelHint')} />
      </Group>
      {doc.reference.dataUrl ? (
        <Group gap={4} wrap="nowrap">
          <Checkbox
            size="xs"
            label={t('workArea.scaleReference')}
            checked={area.scaleModel || area.scaleReference}
            disabled={area.scaleModel}
            onChange={(event) =>
              commit((draft) => {
                draft.workArea.scaleReference = event.currentTarget.checked;
              })
            }
          />
          <Hint text={t('workArea.scaleReferenceHint')} />
        </Group>
      ) : null}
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
      <Checkbox
        size="xs"
        label={t('workArea.guides')}
        checked={showGuides}
        onChange={() => toggleShow('guides')}
      />
      <Text size="xs" c="dimmed" className="mono">
        {t('workArea.area', {
          w: area.width.toFixed(1),
          h: area.height.toFixed(1),
        })}
      </Text>
    </SectionCard>
  );
}
