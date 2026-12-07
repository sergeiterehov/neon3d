import { Checkbox, Group, SegmentedControl, Text } from '@mantine/core';
import { IconRuler2 } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { paletteOf } from '../../path/colors';
import { PaletteEditor } from '../PaletteEditor';

export function TapeSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const setPalette = useProjectStore((state) => state.setPalette);
  const setAutoSplit = useProjectStore((state) => state.setAutoSplit);
  const tape = doc.tape;
  const channelWidth =
    doc.base.channelWidthMode === 'auto'
      ? tape.width + tape.channelClearance * 2
      : doc.base.channelWidth;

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
        <div>
          <Text size="xs" c="dimmed">
            {t('base.channelWidth')}
          </Text>
          <Text size="sm" className="mono">
            {channelWidth.toFixed(2)} mm
          </Text>
        </div>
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
    </SectionCard>
  );
}
