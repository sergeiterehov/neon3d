import { Checkbox, Divider, Group, SegmentedControl, Text } from '@mantine/core';
import { IconLayoutBoard } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { Hint } from '../Hint';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { ColorSetting } from '../ColorSetting';
import { DEFAULT_BASE_COLOR } from '../../path/colors';
import { isOutlinePath } from '../../path/route';

export function BaseSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const base = doc.base;
  const autoChannel = doc.tape.width + doc.tape.channelClearance * 2;
  const channelWidth = base.channelWidthMode === 'auto' ? autoChannel : base.channelWidth;
  // The tape-contour fill only makes sense when tape loops exist (outline routing).
  const hasTapeLoops = doc.subpaths.some((subpath) => isOutlinePath(doc, subpath));

  return (
    <SectionCard variant={variant} title={t('sections.base')} icon={<IconLayoutBoard size={13} />}>
      <SegmentedControl
        size="xs"
        fullWidth
        value={base.method}
        onChange={(value) =>
          commit((draft) => {
            draft.base.method = value as 'rect' | 'stroke';
          })
        }
        data={[
          { value: 'rect', label: t('base.rect') },
          { value: 'stroke', label: t('base.stroke') },
        ]}
      />
      <Group gap={6} wrap="nowrap">
        <Text size="xs" c="dimmed">
          {t('base.method')}
        </Text>
        <Hint text={t(`base.methodHint.${base.method}`)} />
      </Group>
      <NumberField
        label={t('base.thickness')}
        value={base.thickness}
        min={1}
        max={60}
        step={0.5}
        precision={1}
        suffix=" mm"
        onChange={(value) =>
          commit((draft) => {
            draft.base.thickness = value;
          })
        }
      />
      {base.method === 'rect' ? (
        <>
          <Checkbox
            size="xs"
            label={t('base.followWorkArea')}
            checked={base.followWorkArea}
            onChange={(event) =>
              commit((draft) => {
                draft.base.followWorkArea = event.currentTarget.checked;
              })
            }
          />
          <Group grow gap="xs">
            <NumberField
              label={t('base.rectWidth')}
              value={base.followWorkArea ? doc.workArea.width : base.rectWidth}
              min={10}
              max={20000}
              step={10}
              precision={1}
              suffix=" mm"
              disabled={base.followWorkArea}
              onChange={(value) =>
                commit((draft) => {
                  draft.base.rectWidth = value;
                })
              }
            />
            <NumberField
              label={t('base.rectHeight')}
              value={base.followWorkArea ? doc.workArea.height : base.rectHeight}
              min={10}
              max={20000}
              step={10}
              precision={1}
              suffix=" mm"
              disabled={base.followWorkArea}
              onChange={(value) =>
                commit((draft) => {
                  draft.base.rectHeight = value;
                })
              }
            />
          </Group>
          <NumberField
            label={t('base.cornerRadius')}
            value={base.rectRadius}
            min={0}
            max={200}
            step={1}
            precision={1}
            suffix=" mm"
            onChange={(value) =>
              commit((draft) => {
                draft.base.rectRadius = value;
              })
            }
          />
        </>
      ) : null}
      {base.method === 'stroke' ? (
        <>
          <NumberField
            label={t('base.strokeWidth')}
            value={base.strokeWidth}
            min={2}
            max={200}
            step={1}
            precision={1}
            suffix=" mm"
            onChange={(value) =>
              commit((draft) => {
                draft.base.strokeWidth = value;
              })
            }
          />
          <Checkbox
            size="xs"
            label={t('base.fillClosed')}
            checked={base.fillClosed}
            onChange={(event) =>
              commit((draft) => {
                draft.base.fillClosed = event.currentTarget.checked;
              })
            }
          />
          <Group gap={6} wrap="nowrap">
            <Checkbox
              size="xs"
              label={t('base.fillTape')}
              checked={base.fillTapeContour}
              disabled={!hasTapeLoops}
              onChange={(event) =>
                commit((draft) => {
                  draft.base.fillTapeContour = event.currentTarget.checked;
                })
              }
            />
            <Hint text={t('base.fillTapeHint')} />
          </Group>
        </>
      ) : null}
      <Divider
        label={
          <Text fz={10} c="dimmed" fw={600}>
            {t('base.channelMode')}
          </Text>
        }
        labelPosition="left"
      />
      <SegmentedControl
        size="xs"
        fullWidth
        value={base.channelWidthMode}
        onChange={(value) =>
          commit((draft) => {
            draft.base.channelWidthMode = value as 'auto' | 'manual';
            if (value === 'manual') {
              draft.base.channelWidth = draft.tape.width + draft.tape.channelClearance * 2;
            }
          })
        }
        data={[
          { value: 'auto', label: t('base.channelAuto') },
          { value: 'manual', label: t('base.channelManual') },
        ]}
      />
      <Group grow gap="xs">
        <NumberField
          label={t('base.channelWidth')}
          value={channelWidth}
          min={1}
          max={100}
          step={0.1}
          precision={2}
          suffix=" mm"
          disabled={base.channelWidthMode === 'auto'}
          onChange={(value) =>
            commit((draft) => {
              draft.base.channelWidth = value;
            })
          }
        />
        <NumberField
          label={t('base.channelDepth')}
          value={base.channelDepth}
          min={0.2}
          max={40}
          step={0.1}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.base.channelDepth = value;
            })
          }
        />
      </Group>
      <ColorSetting
        label={t('base.color')}
        color={base.color}
        fallback={DEFAULT_BASE_COLOR}
        onChange={(color) =>
          commit((draft) => {
            draft.base.color = color ?? undefined;
          })
        }
      />
    </SectionCard>
  );
}
