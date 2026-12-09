import { Checkbox, Group, Text } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { Hint } from '../Hint';
import { CutInspector } from '../inspector/CutInspector';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';

export function CutSettingsSection({ variant }: { variant?: SectionVariant }) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const setCutEnabled = useProjectStore((state) => state.setCutEnabled);
  const setCutPrinter = useProjectStore((state) => state.setCutPrinter);
  const setCutMinPiece = useProjectStore((state) => state.setCutMinPiece);
  const setCutGap = useProjectStore((state) => state.setCutGap);
  const selectedCutId = useUIStore((state) => state.selectedCutId);

  return (
    <>
      <SectionCard
        variant={variant}
        title={t('cut.title')}
        icon={<IconPrinter size={13} />}
        description={t('cut.hint')}
      >
        <Checkbox
          size="xs"
          label={t('cut.enabled')}
          checked={doc.cut.enabled}
          onChange={(event) => setCutEnabled(event.currentTarget.checked)}
        />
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
        </Group>
        <Group grow gap="xs">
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
          <NumberField
            label={t('cut.margin')}
            value={doc.cut.printer.margin}
            min={0}
            max={50}
            step={1}
            precision={0}
            suffix=" mm"
            onChange={(value) => setCutPrinter({ margin: value })}
          />
        </Group>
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
      </SectionCard>
      {selectedCutId ? (
        <div style={{ marginTop: 'var(--mantine-spacing-md)' }}>
          <CutInspector variant={variant === 'card' ? 'card' : 'sub'} />
        </div>
      ) : null}
    </>
  );
}
