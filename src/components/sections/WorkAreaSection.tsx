import { ActionIcon, Checkbox, Group, Popover, Select, Stack, Tooltip } from '@mantine/core';
import { IconFrame, IconLock, IconLockOpen, IconSettings } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { Hint } from '../Hint';
import { useProjectStore } from '../../store/projectStore';

export function WorkAreaSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const area = doc.workArea;

  const setWorkAreaSize = useProjectStore((state) => state.setWorkAreaSize);
  const setWorkAreaScaleModel = useProjectStore((state) => state.setWorkAreaScaleModel);

  const setWidth = (value: number) => setWorkAreaSize({ width: value });
  const setHeight = (value: number) => setWorkAreaSize({ height: value });
  const lockLabel = t('workArea.lockAspect');

  const extras = (
    <Popover position="bottom-end" withArrow shadow="md" width={288} withinPortal>
      <Popover.Target>
        <Tooltip label={t('workArea.extras')} withArrow openDelay={250}>
          <ActionIcon size="sm" variant="subtle" aria-label={t('workArea.extras')}>
            <IconSettings size={15} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap={8}>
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
          <NumberField
            label={t('strip.snapTolerance')}
            value={doc.tape.snapTolerance}
            min={0.05}
            max={doc.tape.cutPitch / 2}
            step={0.1}
            precision={2}
            suffix=" mm"
            onChange={(value) =>
              commit((draft) => {
                draft.tape.snapTolerance = value;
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
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );

  return (
    <SectionCard
      variant={variant}
      title={t('sections.workArea')}
      icon={<IconFrame size={13} />}
      actions={extras}
    >
      <Group gap="xs" wrap="nowrap" align="flex-end">
        <div style={{ flex: 1 }}>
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
        </div>
        <div style={{ flex: 1 }}>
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
        </div>
        <Tooltip label={lockLabel} withArrow openDelay={250}>
          <ActionIcon
            size={30}
            variant="default"
            className="flat-action"
            aria-label={lockLabel}
            aria-pressed={area.lockAspect}
            onClick={() =>
              commit((draft) => {
                draft.workArea.lockAspect = !draft.workArea.lockAspect;
              })
            }
          >
            {area.lockAspect ? <IconLock size={15} /> : <IconLockOpen size={15} />}
          </ActionIcon>
        </Tooltip>
      </Group>
    </SectionCard>
  );
}
