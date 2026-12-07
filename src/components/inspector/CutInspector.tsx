import { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Divider,
  Group,
  Paper,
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
import { useUIStore } from '../../store/uiStore';
import { useModelStore } from '../../store/modelStore';
import { usePlanStore } from '../../store/planStore';

export function CutInspector({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const setCutJoint = useProjectStore((state) => state.setCutJoint);
  const setCutSeam = useProjectStore((state) => state.setCutSeam);
  const deleteCut = useProjectStore((state) => state.deleteCut);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const building = useModelStore((state) => state.building);
  const pieces = useModelStore((state) => state.pieces);
  const buildRevision = useModelStore((state) => state.buildRevision);
  const [dragPosition, setDragPosition] = useState<number | null>(null);
  const [dragSeam, setDragSeam] = useState<number | null>(null);
  const setCutPreview = useUIStore((state) => state.setCutPreview);

  const cut = doc.cut.cuts.find((item) => item.id === selectedCutId);
  const planPayload = usePlanStore((state) => state.plan);
  const plan = planPayload?.cut ?? null;
  const stale = doc.cut.enabled && (planPayload?.revision ?? -1) !== buildRevision;
  const placement = plan?.joints.find((joint) => joint.cutId === cut?.id);
  const dovetail = plan?.dovetails.find((item) => item.cutId === cut?.id);
  const seam = cut?.seam;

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

  const joint = cut.joint;
  const usableX = doc.cut.printer.bedX - doc.cut.printer.margin * 2;
  const usableY = doc.cut.printer.bedY - doc.cut.printer.margin * 2;
  const fitPieces = pieces ?? [];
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

  return (
    <SectionCard
      title={t('cut.joint')}
      icon={<IconScissors size={13} />}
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
        <Select
          size="xs"
          value={joint.kind}
          onChange={(value) =>
            value && setCutJoint(cut.id, { kind: value as typeof joint.kind })
          }
          data={[
            { value: 'plate-glue', label: t('cut.plateGlue') },
            { value: 'plate-screw', label: t('cut.plateScrew') },
            { value: 'frame-bridge', label: t('cut.frameBridge') },
          ]}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />

        {doc.cut.enabled && joint.kind !== 'frame-bridge' && !placement ? (
          <Alert color="orange" icon={<IconAlertTriangle size={15} />} p={6}>
            <Text size="xs">{t('cut.noRoom')}</Text>
          </Alert>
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
              onChange={(value) => setCutJoint(cut.id, { bridgeLength: value })}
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
            onChange={(value) => setCutJoint(cut.id, { plateLength: value })}
          />
          <NumberField
            label={t('cut.width')}
            value={joint.plateWidth}
            min={10}
            max={60}
            step={1}
            precision={1}
            suffix=" mm"
            onChange={(value) => setCutJoint(cut.id, { plateWidth: value })}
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
            onChange={(value) => setCutJoint(cut.id, { plateThickness: value })}
          />
          <NumberField
            label={t('cut.margin')}
            value={joint.clearance}
            min={0}
            max={0.6}
            step={0.05}
            precision={2}
            suffix=" mm"
            onChange={(value) => setCutJoint(cut.id, { clearance: value })}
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
            onClick={() => setCutJoint(cut.id, { position: undefined })}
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
            setCutJoint(cut.id, { position: value });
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
                onChange={(value) => setCutJoint(cut.id, { pinDiameter: value })}
              />
              <NumberField
                label={t('cut.pinDepth')}
                value={joint.pinDepth}
                min={1.5}
                max={5.5}
                step={0.1}
                precision={2}
                suffix=" mm"
                onChange={(value) => setCutJoint(cut.id, { pinDepth: value })}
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
                onChange={(value) => setCutJoint(cut.id, { screwDiameter: value })}
              />
              <NumberField
                label={t('cut.screwLength')}
                value={joint.screwLength}
                min={4}
                max={20}
                step={1}
                precision={1}
                suffix=" mm"
                onChange={(value) => setCutJoint(cut.id, { screwLength: value })}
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
                onChange={(value) => setCutJoint(cut.id, { screwPilot: value })}
              />
              <NumberField
                label={t('cut.screwPilotDepth')}
                value={joint.screwPilotDepth}
                min={2}
                max={5.5}
                step={0.1}
                precision={2}
                suffix=" mm"
                onChange={(value) => setCutJoint(cut.id, { screwPilotDepth: value })}
              />
            </Group>
          </>
        )}
          </>
        )}

        <Divider />
        <Text size="xs" fw={600}>
          {t('cut.seam')}
        </Text>
        <SegmentedControl
          size="xs"
          fullWidth
          value={seam?.kind ?? 'butt'}
          onChange={(value) => setCutSeam(cut.id, { kind: value as 'butt' | 'dovetail' })}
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
                onChange={(value) => setCutSeam(cut.id, { width: value })}
              />
              <NumberField
                label={t('cut.seamDepth')}
                value={seam.depth}
                min={2}
                max={40}
                step={0.5}
                precision={1}
                suffix=" mm"
                onChange={(value) => setCutSeam(cut.id, { depth: value })}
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
                onChange={(value) => setCutSeam(cut.id, { angle: value })}
              />
              <div>
                <Text size="xs" mb={4}>
                  {t('cut.seamDirection')}
                </Text>
                <SegmentedControl
                  size="xs"
                  fullWidth
                  value={String(seam.direction)}
                  onChange={(value) =>
                    setCutSeam(cut.id, { direction: value === '-1' ? -1 : 1 })
                  }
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
                setCutSeam(cut.id, { position: value });
              }}
            />
            <Hint text={t('cut.seamHint')} />
          </>
        ) : null}

        <Divider />
        <Group justify="space-between">
          <Text size="xs" fw={600}>
            {t('cut.pieces')}
          </Text>
          <Text size="xs" c="dimmed">
            {building ? t('cut.building') : `${fitPieces.length}`}
          </Text>
        </Group>
        {!building && stale ? (
          <Text size="xs" c="orange.4">
            {t('cut.stale')}
          </Text>
        ) : null}
        {!building && fitPieces.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('cut.noPieces')}
          </Text>
        ) : null}
        {fitPieces.map((piece) => {
          const bbox = piece.bbox;
          if (!bbox) return null;
          const sx = bbox.max[0] - bbox.min[0];
          const sy = bbox.max[1] - bbox.min[1];
          const sz = bbox.max[2] - bbox.min[2];
          const fits =
            sx <= usableX &&
            sy <= usableY &&
            sz <= doc.cut.printer.bedZ - doc.cut.printer.margin * 2;
          return (
            <Paper key={`cut-piece-${piece.id}`} p={6} radius="sm" bg="light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-8))">
              <Group justify="space-between" wrap="nowrap">
                <Group gap={6} wrap="nowrap">
                  <Badge size="xs" variant="light">
                    {piece.label}
                  </Badge>
                  <Text size="xs" className="mono">
                    {sx.toFixed(1)} × {sy.toFixed(1)} × {sz.toFixed(1)}
                  </Text>
                </Group>
                <Badge size="xs" variant="light" color={fits ? 'teal' : 'red'}>
                  {fits ? t('cut.fit') : t('cut.over')}
                </Badge>
              </Group>
            </Paper>
          );
        })}
        {placement ? (
          <Text size="xs" c="dimmed">
            {t('cut.plate')}: {placement.length} × {placement.width} mm
          </Text>
        ) : null}
      </Stack>
    </SectionCard>
  );
}
