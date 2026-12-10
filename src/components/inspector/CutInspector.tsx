import { useState } from 'react';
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
import { Hint } from '../Hint';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { boundsOfFaces, fitDovetail, seamsOf, workAreaBounds } from '../../geometry/cuts';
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
  const resetCutSeam = useProjectStore((state) => state.resetCutSeam);
  const deleteCut = useProjectStore((state) => state.deleteCut);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const setCutPreview = useUIStore((state) => state.setCutPreview);
  const selectedJoint = useUIStore((state) => state.selectedJoint);
  const setSelectedJoint = useUIStore((state) => state.setSelectedJoint);
  const [autoFailed, setAutoFailed] = useState(false);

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
  const seam = cut?.seams?.[jointIndex] ?? cut?.seam;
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
  const angle = Math.round((Math.atan2(cut.b.y - cut.a.y, cut.b.x - cut.a.x) * 180) / Math.PI);
  const cutIndex = doc.cut.cuts.findIndex((item) => item.id === cut.id);
  const frameOffset = cut.frameOffset ?? doc.cut.frame.offset;

  return (
    <SectionCard
      variant={variant}
      title={cutIndex >= 0 ? t('cut.item', { n: cutIndex + 1 }) : t('cut.joint')}
      description={`${t('cut.angle')}: ${angle}°`}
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
                setAutoFailed(false);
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
                setAutoFailed(false);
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
            label={
              <Group gap={4} wrap="nowrap">
                <Text size="xs">{t('cut.cutFrameOffset')}</Text>
                <Hint text={t('cut.cutFrameOffsetHint')} />
              </Group>
            }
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
              <Text size="xs" mb={4}>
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
                value={seam.width}
                min={8}
                max={120}
                step={1}
                precision={1}
                suffix=" mm"
                onChange={(value) => patchSeam({ width: value })}
              />
              <NumberField
                label={t('cut.seamDepth')}
                value={seam.depth}
                min={2}
                max={40}
                step={0.5}
                precision={1}
                suffix=" mm"
                onChange={(value) => patchSeam({ depth: value })}
              />
            </Group>
            <Group justify="flex-end" wrap="nowrap">
              <Group gap={2} wrap="nowrap">
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    if (!planPayload || !plan) return;
                    const fit = fitDovetail({
                      cut,
                      others: doc.cut.cuts.filter((item) => item.id !== cut.id),
                      seam: jointIndex,
                      baseFaces: planPayload.baseFaces,
                      channelFaces: planPayload.channelFaces,
                      frameRing: plan.frameRing,
                      holes: planPayload.holes,
                      holeRadius: doc.tape.holeDiameter / 2,
                      bounds: plan.bounds,
                    });
                    if (fit) {
                      patchSeam(fit);
                      setAutoFailed(false);
                    } else {
                      setAutoFailed(true);
                    }
                  }}
                >
                  {t('cut.autoSeam')}
                </Button>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    resetCutSeam(cut.id, jointIndex);
                    setAutoFailed(false);
                  }}
                >
                  {t('cut.resetSeam')}
                </Button>
                {seamCount > 1 && seamOverridden ? (
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    onClick={() => applyCutSeamToAll(cut.id, jointIndex)}
                  >
                    {t('cut.seamApplyAll')}
                  </Button>
                ) : null}
              </Group>
            </Group>
            {autoFailed ? (
              <Text size="xs" c="orange.4">
                {t('cut.autoSeamFailed')}
              </Text>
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
