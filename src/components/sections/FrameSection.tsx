import { Group, Slider, Stack, Switch, Text } from '@mantine/core';
import { IconBorderAll } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard } from '../SectionCard';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';

export function FrameSection() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const frame = doc.frame;

  return (
    <SectionCard
      title={t('sections.frame')}
      icon={<IconBorderAll size={13} />}
      description={t('frame.separateHint')}
      actions={
        <Switch
          size="xs"
          checked={frame.enabled}
          onChange={(event) =>
            commit((draft) => {
              draft.frame.enabled = event.currentTarget.checked;
            })
          }
          aria-label={t('frame.enabled')}
        />
      }
    >
      <Group grow gap="xs">
        <NumberField
          label={t('frame.thickness')}
          value={frame.thickness}
          min={0.8}
          max={30}
          step={0.2}
          precision={1}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.frame.thickness = value;
            })
          }
        />
        <NumberField
          label={t('frame.depth')}
          value={frame.depth}
          min={2}
          max={200}
          step={1}
          precision={1}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.frame.depth = value;
            })
          }
        />
      </Group>
      <Group grow gap="xs">
        <NumberField
          label={t('frame.edgeLip')}
          value={frame.edgeLip}
          min={0}
          max={30}
          step={0.2}
          precision={1}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.frame.edgeLip = value;
            })
          }
        />
        <NumberField
          label={t('frame.lapDepth')}
          value={frame.lapDepth}
          min={0}
          max={20}
          step={0.1}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.frame.lapDepth = value;
            })
          }
        />
        <NumberField
          label={t('frame.glueGap')}
          value={frame.glueGap}
          min={0}
          max={1}
          step={0.05}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.frame.glueGap = value;
            })
          }
        />
      </Group>
      <Text size="xs" c="dimmed" lh={1.35}>
        {t('frame.enabledHint')}
      </Text>
      <Switch
        size="xs"
        label={t('frame.cableHole')}
        checked={frame.cableHoleEnabled}
        onChange={(event) =>
          commit((draft) => {
            draft.frame.cableHoleEnabled = event.currentTarget.checked;
          })
        }
      />
      {frame.cableHoleEnabled ? (
        <Stack gap={4}>
          <Group grow gap="xs">
            <NumberField
              label={t('frame.cableHoleDiameter')}
              value={frame.cableHoleDiameter}
              min={2}
              max={40}
              step={0.5}
              precision={1}
              suffix=" mm"
              onChange={(value) =>
                commit((draft) => {
                  draft.frame.cableHoleDiameter = value;
                })
              }
            />
          </Group>
          <div>
            <Group justify="space-between">
              <Text size="xs">{t('frame.cableHolePosition')}</Text>
              <Text size="xs" c="dimmed" className="mono">
                {Math.round(frame.cableHolePosition * 100)}%
              </Text>
            </Group>
            <Slider
              size="xs"
              min={0}
              max={1}
              step={0.01}
              value={frame.cableHolePosition}
              onChange={(value) =>
                commit((draft) => {
                  draft.frame.cableHolePosition = value;
                })
              }
            />
          </div>
        </Stack>
      ) : null}
    </SectionCard>
  );
}
