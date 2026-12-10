import { Checkbox, Group, SegmentedControl } from '@mantine/core';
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
  // The tape-contour fill only makes sense when tape loops exist (outline routing).
  const hasTapeLoops = doc.subpaths.some((subpath) => isOutlinePath(doc, subpath));

  return (
    <SectionCard
      variant={variant}
      title={t('sections.base')}
      icon={<IconLayoutBoard size={13} />}
      actions={
        <ColorSetting
          compact
          label={t('base.color')}
          color={base.color}
          fallback={DEFAULT_BASE_COLOR}
          onChange={(color) =>
            commit((draft) => {
              draft.base.color = color ?? undefined;
            })
          }
        />
      }
    >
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
      {base.method === 'rect' ? (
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
      ) : null}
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
    </SectionCard>
  );
}
