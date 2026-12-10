import { Group, Switch, Tooltip } from '@mantine/core';
import { IconBorderAll } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { ColorSetting } from '../ColorSetting';
import { DEFAULT_FRAME_COLOR } from '../../path/colors';

/** The separate back wall glued behind the base, with its wire cavity. */
export function FrameSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const frame = doc.frame;
  const base = doc.base;

  return (
    <SectionCard
      variant={variant}
      title={t('sections.frame')}
      icon={<IconBorderAll size={13} />}
      description={t('frame.separateHint')}
      actions={
        <Group gap={8} wrap="nowrap">
          <ColorSetting
            compact
            label={t('frame.color')}
            color={frame.color}
            fallback={frame.color ?? base.color ?? DEFAULT_FRAME_COLOR}
            inherited={!frame.color}
            onChange={(color) =>
              commit((draft) => {
                draft.frame.color = color ?? undefined;
              })
            }
          />
          <Tooltip label={t('frame.enabledHint')} withArrow openDelay={300}>
            <Switch
              size="xs"
              aria-label={t('sections.frame')}
              checked={frame.enabled}
              onChange={(event) =>
                commit((draft) => {
                  draft.frame.enabled = event.currentTarget.checked;
                })
              }
            />
          </Tooltip>
        </Group>
      }
    >
      {frame.enabled ? (
        <>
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
          </Group>
          <Group grow gap="xs">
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
          </Group>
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
        </>
      ) : null}
    </SectionCard>
  );
}
