import { Group } from '@mantine/core';
import { IconBulb } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { Hint } from '../Hint';
import { useProjectStore } from '../../store/projectStore';
import { paletteOf } from '../../path/colors';
import { PaletteEditor } from '../PaletteEditor';

/** Tape itself: palette, size, cut grid and the electrical numbers. */
export function TapeSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const setPalette = useProjectStore((state) => state.setPalette);
  const tape = doc.tape;

  return (
    <SectionCard variant={variant} title={t('sections.tape')} icon={<IconBulb size={13} />}>
      <PaletteEditor palette={paletteOf(doc)} onChange={setPalette} />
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
      <Group grow gap="xs" align="flex-end">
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
          label={
            <Group gap={4} wrap="nowrap">
              {t('tape.cutTolerance')}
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
    </SectionCard>
  );
}
