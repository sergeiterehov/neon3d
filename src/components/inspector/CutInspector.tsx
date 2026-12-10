import {
  ActionIcon,
  Alert,
  Button,
  Group,
  SegmentedControl,
  Select,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconAlertTriangle, IconScissors, IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { FieldLabel } from '../Hint';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { boundsOfFaces, seamAt, seamsOf, workAreaBounds } from '../../geometry/cuts';
import { useUIStore } from '../../store/uiStore';
import { usePlanStore } from '../../store/planStore';
import type { CutSeamSettings } from '../../types/project';

/** One cut: its seams and the seam joint below the selected one. */
export function CutInspector({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const setCutSeam = useProjectStore((state) => state.setCutSeam);
  const setCutFrameOffset = useProjectStore((state) => state.setCutFrameOffset);
  const applyCutSeamToAll = useProjectStore((state) => state.applyCutSeamToAll);
  const deleteCut = useProjectStore((state) => state.deleteCut);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const setCutPreview = useUIStore((state) => state.setCutPreview);
  const selectedJoint = useUIStore((state) => state.selectedJoint);
  const setSelectedJoint = useUIStore((state) => state.setSelectedJoint);

  const cut = doc.cut.cuts.find((item) => item.id === selectedCutId);
  const planPayload = usePlanStore((state) => state.plan);
  const plan = planPayload?.cut ?? null;
  const planSeamCount = plan?.seams.filter((item) => item.cutId === cut?.id).length ?? 0;
  const seamTotal = planSeamCount > 0
    ? planSeamCount
    : cut && planPayload?.baseFaces?.length
      ? Math.max(1, (() => {
          const bounds = boundsOfFaces(planPayload.baseFaces, 10);
          const others = doc.cut.cuts.filter((item) => item.id !== cut.id);
          return bounds
            ? seamsOf(cut, others, planPayload.baseFaces, workAreaBounds(doc.workArea))
            : 1;
        })())
      : 1;
  const jointIndex = Math.min(selectedJoint, Math.max(0, seamTotal - 1));
  const dovetail = plan?.dovetails.find(
    (item) => item.cutId === cut?.id && item.seam === jointIndex,
  );
  const seam = cut ? seamAt(cut, jointIndex) : undefined;
  const inactive = !!cut && (plan?.inactiveCuts ?? []).includes(cut.id);
  const seamOverridden = (cut?.seams?.length ?? 0) > 0;

  if (!cut) {
    return (
      <SectionCard variant={variant} title={t('cut.title')} icon={<IconScissors size={13} />}>
        <Text size="xs" c="dimmed">
          {t('cut.noSelection')}
        </Text>
      </SectionCard>
    );
  }

  const patchSeam = (patch: Partial<CutSeamSettings>) =>
    setCutSeam(cut.id, patch, jointIndex);
  const seamCount = Math.max(1, seamTotal, cut.seams?.length ?? 0);
  const cutIndex = doc.cut.cuts.findIndex((item) => item.id === cut.id);
  const frameOffset = cut.frameOffset ?? doc.cut.frame.offset;

  return (
    <SectionCard
      variant={variant}
      title={cutIndex >= 0 ? t('cut.item', { n: cutIndex + 1 }) : t('cut.joint')}
      actions={
        <Tooltip label={t('cut.delete')} withArrow>
          <ActionIcon
            size="sm"
            variant="subtle"
            color="red"
            aria-label={t('cut.delete')}
            onClick={() => {
              deleteCut(cut.id);
              setSelectedCut(null);
              setCutPreview(null);
            }}
          >
            <IconTrash size={14} />
          </ActionIcon>
        </Tooltip>
      }
    >
      <SectionCard variant="sub" title={t('cut.seams')}>
        {inactive ? (
          <Text size="xs" c="dimmed">
            {t('cut.mergedAway')}
          </Text>
        ) : null}
        {seamCount > 1 ? (
          seamCount > 4 ? (
            <Select
              size="xs"
              value={String(jointIndex)}
              onChange={(value) => {
                setSelectedJoint(Number(value));
              }}
              data={Array.from({ length: seamCount }, (_, index) => ({
                value: String(index),
                label: `${index + 1}`,
              }))}
              allowDeselect={false}
              comboboxProps={{ withinPortal: true }}
            />
          ) : (
            <SegmentedControl
              size="xs"
              fullWidth
              value={String(jointIndex)}
              onChange={(value) => {
                setSelectedJoint(Number(value));
              }}
              data={Array.from({ length: seamCount }, (_, index) => ({
                value: String(index),
                label: String(index + 1),
              }))}
            />
          )
        ) : null}
        {doc.cut.frame.enabled ? (
          <NumberField
            label={<FieldLabel hint={t('cut.cutFrameOffsetHint')}>{t('cut.cutFrameOffset')}</FieldLabel>}
            value={cut.frameOffset}
            placeholder={String(Math.round(frameOffset * 10) / 10)}
            min={1}
            max={200}
            step={1}
            precision={1}
            suffix=" mm"
            onChange={(value) => setCutFrameOffset(cut.id, value)}
            onClear={() => setCutFrameOffset(cut.id, undefined)}
          />
        ) : null}
        {seam?.kind === 'dovetail' ? (
          <>
            {!dovetail ? (
              <Alert color="orange" icon={<IconAlertTriangle size={15} />} p={6}>
                <Text size="xs">{t('cut.seamNoRoom')}</Text>
              </Alert>
            ) : null}
            {dovetail &&
            seam &&
            (Math.abs(dovetail.settings.width - seam.width) > 0.01 ||
              Math.abs(dovetail.settings.depth - seam.depth) > 0.01) ? (
              <Text size="xs" c="dimmed">
                {t('cut.seamShrunk', {
                  width: dovetail.settings.width,
                  depth: dovetail.settings.depth,
                })}
              </Text>
            ) : null}
            <div>
              <Text className="field-label" mb={4}>
                {t('cut.seamDirection')}
              </Text>
              <SegmentedControl
                size="xs"
                fullWidth
                value={String(seam.direction)}
                onChange={(value) => patchSeam({ direction: value === '-1' ? -1 : 1 })}
                data={[
                  { value: '1', label: t('cut.seamLeft') },
                  { value: '-1', label: t('cut.seamRight') },
                ]}
              />
            </div>
            <Group grow gap="xs">
              <NumberField
                label={t('cut.seamWidth')}
                value={cut.seams?.[jointIndex]?.width}
                placeholder={String(seam.width)}
                min={8}
                max={120}
                step={1}
                precision={1}
                suffix=" mm"
                onChange={(value) => patchSeam({ width: value })}
                onClear={() => patchSeam({ width: undefined })}
              />
              <NumberField
                label={t('cut.seamDepth')}
                value={cut.seams?.[jointIndex]?.depth}
                placeholder={String(seam.depth)}
                min={2}
                max={40}
                step={0.5}
                precision={1}
                suffix=" mm"
                onChange={(value) => patchSeam({ depth: value })}
                onClear={() => patchSeam({ depth: undefined })}
              />
            </Group>
            {seamCount > 1 && seamOverridden ? (
              <Group justify="flex-end" wrap="nowrap">
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => applyCutSeamToAll(cut.id, jointIndex)}
                >
                  {t('cut.seamApplyAll')}
                </Button>
              </Group>
            ) : null}
            {dovetail && Math.abs(dovetail.position - seam.position) > 0.015 ? (
              <Text size="xs" c="orange.4">
                {t('cut.seamShifted', { value: Math.round(dovetail.position * 100) })}
              </Text>
            ) : null}
          </>
        ) : (
          <Text size="xs" c="dimmed">
            {t('cut.seamNoneHint')}
          </Text>
        )}
      </SectionCard>
    </SectionCard>
  );
}
