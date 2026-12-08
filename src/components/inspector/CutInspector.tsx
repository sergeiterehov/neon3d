import { useState } from 'react';
import {
  Alert,
  Button,
  Divider,
  Group,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Text,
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

export function CutInspector({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const setCutJoint = useProjectStore((state) => state.setCutJoint);
  const setCutSeam = useProjectStore((state) => state.setCutSeam);
  const applyCutSeamToAll = useProjectStore((state) => state.applyCutSeamToAll);
  const resetCutSeam = useProjectStore((state) => state.resetCutSeam);
  const deleteCut = useProjectStore((state) => state.deleteCut);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const [dragPosition, setDragPosition] = useState<number | null>(null);
  const [dragSeam, setDragSeam] = useState<number | null>(null);
  const [autoFailed, setAutoFailed] = useState(false);
  const setCutPreview = useUIStore((state) => state.setCutPreview);
  const selectedJoint = useUIStore((state) => state.selectedJoint);
  const setSelectedJoint = useUIStore((state) => state.setSelectedJoint);

  const cut = doc.cut.cuts.find((item) => item.id === selectedCutId);
  const planPayload = usePlanStore((state) => state.plan);
  const plan = planPayload?.cut ?? null;
  const planJoints = plan?.joints.filter((joint) => joint.cutId === cut?.id) ?? [];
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
  const placement = planJoints.find((joint) => joint.seam === jointIndex);
  const dovetail = plan?.dovetails.find(
    (item) => item.cutId === cut?.id && item.seam === jointIndex,
  );
  const seam = cut?.seams?.[jointIndex] ?? cut?.seam;
  const inactive = !!cut && (plan?.inactiveCuts ?? []).includes(cut.id);
  const seamOverridden = (cut?.seams?.length ?? 0) > 0;

  if (!cut) {
    return (
      <SectionCard
      variant={variant}
        title={t('cut.title')}
        icon={<IconScissors size={13} />}
        description={t('cut.noSelection')}
      >
        <Text size="xs" c="dimmed">
          {t('cut.noSelection')}
        </Text>
      </SectionCard>
    );
  }

  const joint = cut.joints?.[jointIndex] ?? cut.joint;
  const patchJoint = (patch: Partial<typeof cut.joint>) =>
    setCutJoint(cut.id, patch, jointIndex);
  const patchSeam = (patch: Partial<CutSeamSettings>) =>
    setCutSeam(cut.id, patch, jointIndex);
  const seamCount = Math.max(1, seamTotal, cut.joints?.length ?? 0);
  const angle = Math.round((Math.atan2(cut.b.y - cut.a.y, cut.b.x - cut.a.x) * 180) / Math.PI);
  const cutDx = cut.b.x - cut.a.x;
  const cutDy = cut.b.y - cut.a.y;
  const cutLengthSq = cutDx * cutDx + cutDy * cutDy;
  const autoPosition =
    placement && cutLengthSq > 1e-6
      ? ((placement.center.x - cut.a.x) * cutDx + (placement.center.y - cut.a.y) * cutDy) /
        cutLengthSq
      : 0.5;
  const position = joint.position ?? Math.max(0, Math.min(1, autoPosition));
  const shownPosition = dragPosition ?? position;
  const previewAt = (value: number | null) => {
    setCutPreview(value === null ? null : { cutId: cut.id, position: value });
  };

  const cutIndex = doc.cut.cuts.findIndex((item) => item.id === cut.id);

  return (
    <SectionCard
      variant={variant}
      title={cutIndex >= 0 ? t('cut.item', { n: cutIndex + 1 }) : t('cut.joint')}
      description={`${t('cut.angle')}: ${angle}°`}
      actions={
        <Button
          size="compact-xs"
          variant="subtle"
          color="red"
          leftSection={<IconTrash size={12} />}
          onClick={() => {
            deleteCut(cut.id);
            setSelectedCut(null);
          }}
        >
          {t('cut.delete')}
        </Button>
      }
    >
      <Stack gap="xs">
        {inactive ? (
          <Text size="xs" c="dimmed">
            {t('cut.mergedAway')}
          </Text>
        ) : null}
        {seamCount > 1 ? (
          <div>
            <Group gap={4} wrap="nowrap" mb={4}>
              <Text size="xs">{t('cut.jointIndex')}</Text>
              <Hint text={t('cut.jointIndexHint')} />
            </Group>
            {seamCount > 4 ? (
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
            )}
          </div>
        ) : null}
        <Select
          size="xs"
          value={joint.kind}
          onChange={(value) =>
            value && patchJoint({ kind: value as typeof joint.kind })
          }
          data={[
            { value: 'plate-glue', label: t('cut.plateGlue') },
            { value: 'plate-screw', label: t('cut.plateScrew') },
            { value: 'frame-bridge', label: t('cut.frameBridge') },
          ]}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />

        {doc.cut.enabled && !inactive && joint.kind !== 'frame-bridge' && !placement ? (
          <Alert color="orange" icon={<IconAlertTriangle size={15} />} p={6}>
            <Text size="xs">{t('cut.noRoom')}</Text>
          </Alert>
        ) : null}
        {placement &&
        typeof joint.position === 'number' &&
        Math.abs(autoPosition - joint.position) > 0.015 ? (
          <Text size="xs" c="orange.4">
            {t('cut.jointShifted', { value: Math.round(autoPosition * 100) })}
          </Text>
        ) : null}
        {joint.kind === 'plate-screw' &&
        (joint.screwPilotDepth > doc.base.thickness - 1 ||
          joint.screwLength - joint.plateThickness > doc.base.thickness - 1) ? (
          <Alert color="orange" icon={<IconAlertTriangle size={15} />} p={6}>
            <Text size="xs">{t('cut.screwTooDeep')}</Text>
          </Alert>
        ) : null}

        {joint.kind === 'frame-bridge' ? (
          <>
            {!doc.frame.enabled ? (
              <Alert color="orange" icon={<IconAlertTriangle size={15} />} p={6}>
                <Text size="xs">{t('cut.bridgeNoFrame')}</Text>
              </Alert>
            ) : null}
            <NumberField
              label={
                <Group gap={4} wrap="nowrap">
                  <Text size="xs">{t('cut.bridgeLength')}</Text>
                  <Hint text={t('cut.bridgeHint')} />
                </Group>
              }
              value={joint.bridgeLength}
              min={20}
              max={200}
              step={5}
              precision={0}
              suffix=" mm"
              onChange={(value) => patchJoint({ bridgeLength: value })}
            />

          </>
        ) : (
          <>
        <Text size="xs" fw={600}>
          {t('cut.plate')}
        </Text>
        <Group grow gap="xs">
          <NumberField
            label={t('cut.length')}
            value={joint.plateLength}
            min={16}
            max={160}
            step={1}
            precision={1}
            suffix=" mm"
            onChange={(value) => patchJoint({ plateLength: value })}
          />
          <NumberField
            label={t('cut.width')}
            value={joint.plateWidth}
            min={10}
            max={60}
            step={1}
            precision={1}
            suffix=" mm"
            onChange={(value) => patchJoint({ plateWidth: value })}
          />
        </Group>
        <Group grow gap="xs">
          <NumberField
            label={t('cut.thickness')}
            value={joint.plateThickness}
            min={1.6}
            max={8}
            step={0.2}
            precision={1}
            suffix=" mm"
            onChange={(value) => patchJoint({ plateThickness: value })}
          />
          <NumberField
            label={t('cut.margin')}
            value={joint.clearance}
            min={0}
            max={0.6}
            step={0.05}
            precision={2}
            suffix=" mm"
            onChange={(value) => patchJoint({ clearance: value })}
          />
        </Group>

        <Group justify="space-between" mt={4}>
          <Group gap={4} wrap="nowrap">
            <Text size="xs" fw={600}>
              {t('cut.position')}
            </Text>
            <Hint text={t('cut.positionHint')} />
          </Group>
          <Button
            size="compact-xs"
            variant="subtle"
            onClick={() => patchJoint({ position: undefined })}
          >
            {t('cut.autoPosition')}
          </Button>
        </Group>
        <Slider
          size="xs"
          min={0}
          max={1}
          step={0.01}
          value={shownPosition}
          onChange={(value) => {
            setDragPosition(value);
            previewAt(value);
          }}
          onChangeEnd={(value) => {
            setDragPosition(null);
            previewAt(null);
            patchJoint({ position: value });
          }}
          disabled={!doc.cut.enabled}
        />


        {joint.kind === 'plate-glue' ? (
          <>
            <Divider />
            <Text size="xs" fw={600}>
              {t('cut.pins')}
            </Text>
            <Group grow gap="xs">
              <NumberField
                label={t('cut.pinDiameter')}
                value={joint.pinDiameter}
                min={1.5}
                max={6}
                step={0.1}
                precision={2}
                suffix=" mm"
                onChange={(value) => patchJoint({ pinDiameter: value })}
              />
              <NumberField
                label={t('cut.pinDepth')}
                value={joint.pinDepth}
                min={1.5}
                max={5.5}
                step={0.1}
                precision={2}
                suffix=" mm"
                onChange={(value) => patchJoint({ pinDepth: value })}
              />
            </Group>
          </>
        ) : (
          <>
            <Divider />
            <Text size="xs" fw={600}>
              {t('cut.screws')}
            </Text>
            <Group grow gap="xs">
              <NumberField
                label={t('cut.screwDiameter')}
                value={joint.screwDiameter}
                min={2}
                max={6}
                step={0.1}
                precision={2}
                suffix=" mm"
                onChange={(value) => patchJoint({ screwDiameter: value })}
              />
              <NumberField
                label={t('cut.screwLength')}
                value={joint.screwLength}
                min={4}
                max={20}
                step={1}
                precision={1}
                suffix=" mm"
                onChange={(value) => patchJoint({ screwLength: value })}
              />
            </Group>
            <Group grow gap="xs">
              <NumberField
                label={t('cut.screwPilot')}
                value={joint.screwPilot}
                min={1.4}
                max={5.5}
                step={0.1}
                precision={2}
                suffix=" mm"
                onChange={(value) => patchJoint({ screwPilot: value })}
              />
              <NumberField
                label={t('cut.screwPilotDepth')}
                value={joint.screwPilotDepth}
                min={2}
                max={5.5}
                step={0.1}
                precision={2}
                suffix=" mm"
                onChange={(value) => patchJoint({ screwPilotDepth: value })}
              />
            </Group>
          </>
        )}
          </>
        )}

        <Divider />
        <Group justify="space-between" wrap="nowrap">
          <Group gap={4} wrap="nowrap">
            <Text size="xs" fw={600}>
              {seamCount > 1 ? t('cut.seamIndex', { index: jointIndex + 1 }) : t('cut.seam')}
            </Text>
            {seamCount > 1 ? <Hint text={t('cut.seamHintPerSeam')} /> : null}
          </Group>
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
        <SegmentedControl
          size="xs"
          fullWidth
          value={seam?.kind ?? 'butt'}
          onChange={(value) => patchSeam({ kind: value as 'butt' | 'dovetail' })}
          data={[
            { value: 'butt', label: t('cut.seamButt') },
            { value: 'dovetail', label: t('cut.seamDovetail') },
          ]}
        />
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
            {dovetail && Math.abs(dovetail.position - seam.position) > 0.015 ? (
              <Text size="xs" c="orange.4">
                {t('cut.seamShifted', { value: Math.round(dovetail.position * 100) })}
              </Text>
            ) : null}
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
            <Group grow gap="xs">
              <NumberField
                label={t('cut.seamAngle')}
                value={seam.angle}
                min={0}
                max={30}
                step={1}
                precision={0}
                suffix="°"
                onChange={(value) => patchSeam({ angle: value })}
              />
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
            </Group>
            <Group justify="space-between">
              <Text size="xs">{t('cut.seamPosition')}</Text>
              <Text size="xs" c="dimmed">
                {Math.round(seam.position * 100)}%
              </Text>
            </Group>
            <Slider
              size="xs"
              min={0.05}
              max={0.95}
              step={0.01}
              value={dragSeam ?? seam.position}
              onChange={(value) => {
                setDragSeam(value);
                previewAt(value);
              }}
              onChangeEnd={(value) => {
                setDragSeam(null);
                previewAt(null);
                patchSeam({ position: value });
              }}
            />
            <Hint text={t('cut.seamHint')} />
          </>
        ) : null}

      </Stack>
    </SectionCard>
  );
}
