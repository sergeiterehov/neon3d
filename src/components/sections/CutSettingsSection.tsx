import { Box, Group, SegmentedControl, Switch, Text, Tooltip } from '@mantine/core';
import { IconPuzzle } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { Hint } from '../Hint';
import { useProjectStore } from '../../store/projectStore';
import type { SeamKind } from '../../types/project';

/** Project-wide print cut settings: bed, piece merging and the seam joint. */
export function CutSettingsSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const setCutEnabled = useProjectStore((state) => state.setCutEnabled);
  const setCutPrinter = useProjectStore((state) => state.setCutPrinter);
  const setCutMinPiece = useProjectStore((state) => state.setCutMinPiece);
  const setCutGap = useProjectStore((state) => state.setCutGap);
  const setCutSeamDefault = useProjectStore((state) => state.setCutSeamDefault);
  const setCutFrameJoint = useProjectStore((state) => state.setCutFrameJoint);
  const seam = doc.cut.seam;
  const frameJoint = doc.cut.frame;

  return (
    <>
      <SectionCard
        variant={variant}
        title={t('cut.title')}
        icon={<IconPuzzle size={13} />}
        description={t('cut.hint')}
        actions={
          <Switch
            size="xs"
            aria-label={t('cut.enabled')}
            checked={doc.cut.enabled}
            onChange={(event) => setCutEnabled(event.currentTarget.checked)}
          />
        }
      >
        <Group grow gap="xs">
          <NumberField
            label={t('cut.bedX')}
            value={doc.cut.printer.bedX}
            min={60}
            max={2000}
            step={5}
            precision={0}
            suffix=" mm"
            onChange={(value) => setCutPrinter({ bedX: value })}
          />
          <NumberField
            label={t('cut.bedY')}
            value={doc.cut.printer.bedY}
            min={60}
            max={2000}
            step={5}
            precision={0}
            suffix=" mm"
            onChange={(value) => setCutPrinter({ bedY: value })}
          />
          <NumberField
            label={t('cut.bedZ')}
            value={doc.cut.printer.bedZ}
            min={60}
            max={2000}
            step={5}
            precision={0}
            suffix=" mm"
            onChange={(value) => setCutPrinter({ bedZ: value })}
          />
        </Group>
        <Group grow gap="xs">
          <NumberField
            label={
              <Group gap={4} wrap="nowrap">
                <Text size="xs">{t('cut.minPiece')}</Text>
                <Hint text={t('cut.minPieceHint')} />
              </Group>
            }
            value={doc.cut.minPiece}
            min={0}
            max={30}
            step={1}
            precision={0}
            suffix=" mm"
            onChange={setCutMinPiece}
          />
          <NumberField
            label={
              <Group gap={4} wrap="nowrap">
                <Text size="xs">{t('cut.gap')}</Text>
                <Hint text={t('cut.gapHint')} />
              </Group>
            }
            value={doc.cut.gap}
            min={0}
            max={3}
            step={0.05}
            precision={2}
            suffix=" mm"
            onChange={setCutGap}
          />
        </Group>
      </SectionCard>

      <div style={{ marginTop: 'var(--mantine-spacing-md)' }}>
        <SectionCard variant="sub" title={t('cut.joint')}>
          <Group gap={6} wrap="nowrap" mb={4}>
            <Text size="xs">{t('cut.seamKind')}</Text>
            <Hint text={t('cut.seamKindHint')} />
          </Group>
          <SegmentedControl
            size="xs"
            fullWidth
            value={seam.kind}
            onChange={(value) => setCutSeamDefault({ kind: value as SeamKind })}
            data={[
              { value: 'butt', label: t('cut.seamNone') },
              { value: 'dovetail', label: t('cut.seamDovetail') },
            ]}
          />
          {seam.kind === 'dovetail' ? (
            <>
              <Group grow gap="xs">
                <NumberField
                  label={t('cut.seamWidth')}
                  value={seam.width}
                  min={8}
                  max={120}
                  step={1}
                  precision={1}
                  suffix=" mm"
                  onChange={(value) => setCutSeamDefault({ width: value })}
                />
                <NumberField
                  label={t('cut.seamDepth')}
                  value={seam.depth}
                  min={2}
                  max={40}
                  step={0.5}
                  precision={1}
                  suffix=" mm"
                  onChange={(value) => setCutSeamDefault({ depth: value })}
                />
                <NumberField
                  label={t('cut.seamAngle')}
                  value={seam.angle}
                  min={0}
                  max={30}
                  step={1}
                  precision={0}
                  suffix="°"
                  onChange={(value) => setCutSeamDefault({ angle: value })}
                />
              </Group>
            </>
          ) : null}
        </SectionCard>
      </div>

      <div style={{ marginTop: 'var(--mantine-spacing-md)' }}>
        <SectionCard
          variant="sub"
          title={t('cut.frameJoint')}
          description={t('cut.frameJointHint')}
          actions={
            <Tooltip
              label={t('cut.frameJointNoFrame')}
              withArrow
              openDelay={150}
              disabled={doc.frame.enabled}
            >
              {/* A disabled switch swallows pointer events, so the tooltip needs its box. */}
              <Box component="span" style={{ display: 'inline-flex' }}>
                <Switch
                  size="xs"
                  aria-label={t('cut.frameJoint')}
                  checked={frameJoint.enabled && doc.frame.enabled}
                  disabled={!doc.frame.enabled}
                  onChange={(event) =>
                    setCutFrameJoint({ enabled: event.currentTarget.checked })
                  }
                />
              </Box>
            </Tooltip>
          }
        >
          {frameJoint.enabled && doc.frame.enabled ? (
            <NumberField
              label={
                <Group gap={4} wrap="nowrap">
                  <Text size="xs">{t('cut.frameOffset')}</Text>
                  <Hint text={t('cut.frameOffsetHint')} />
                </Group>
              }
              value={frameJoint.offset}
              min={1}
              max={200}
              step={1}
              precision={1}
              suffix=" mm"
              onChange={(value) => setCutFrameJoint({ offset: value })}
            />
          ) : null}
        </SectionCard>
      </div>
    </>
  );
}
