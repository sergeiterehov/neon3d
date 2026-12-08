import { Button, Group, Stack, Text } from '@mantine/core';
import { IconRuler2, IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';
import { rulerLength } from '../../lib/ruler';

export function RulerSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const rulers = useProjectStore((state) => state.doc.rulers);
  const setRulerPoints = useProjectStore((state) => state.setRulerPoints);
  const deleteRuler = useProjectStore((state) => state.deleteRuler);
  const selectedRulerId = useUIStore((state) => state.selectedRulerId);
  const setSelectedRuler = useUIStore((state) => state.setSelectedRuler);
  const openCalibrate = useUIStore((state) => state.openCalibrate);
  const ruler = rulers.find((item) => item.id === selectedRulerId);

  if (!ruler) {
    return (
      <SectionCard variant={variant} title={t('sections.ruler')} icon={<IconRuler2 size={13} />}>
        <Text size="xs" c="dimmed">
          {t('ruler.empty')}
        </Text>
      </SectionCard>
    );
  }

  const setPoint = (which: 'a' | 'b', axis: 'x' | 'y', value: number) => {
    const point = { ...ruler[which], [axis]: value };
    setRulerPoints(
      ruler.id,
      which === 'a' ? point : ruler.a,
      which === 'b' ? point : ruler.b,
      true,
    );
  };

  // The end is edited as an offset from the start: moving the start keeps the length.
  const setOffset = (axis: 'x' | 'y', value: number) => {
    const end = {
      x: axis === 'x' ? ruler.a.x + value : ruler.b.x,
      y: axis === 'y' ? ruler.a.y + value : ruler.b.y,
    };
    setRulerPoints(ruler.id, ruler.a, end, true);
  };
  const offsetX = ruler.b.x - ruler.a.x;
  const offsetY = ruler.b.y - ruler.a.y;

  return (
    <SectionCard variant={variant} title={t('sections.ruler')} icon={<IconRuler2 size={13} />}>
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {t('ruler.length')}
          </Text>
          <Text size="sm" className="mono">
            {rulerLength(ruler).toFixed(2)} mm
          </Text>
        </Group>
        <Text size="xs" c="dimmed">
          {t('ruler.start')}
        </Text>
        <Group grow gap="xs">
          <NumberField
            label="X1"
            value={ruler.a.x}
            min={-100000}
            max={100000}
            step={1}
            precision={2}
            suffix=" mm"
            onChange={(value) => setPoint('a', 'x', value)}
          />
          <NumberField
            label="Y1"
            value={ruler.a.y}
            min={-100000}
            max={100000}
            step={1}
            precision={2}
            suffix=" mm"
            onChange={(value) => setPoint('a', 'y', value)}
          />
        </Group>
        <Text size="xs" c="dimmed">
          {t('ruler.endOffset')}
        </Text>
        <Group grow gap="xs">
          <NumberField
            label="ΔX"
            value={offsetX}
            min={-100000}
            max={100000}
            step={1}
            precision={2}
            suffix=" mm"
            onChange={(value) => setOffset('x', value)}
          />
          <NumberField
            label="ΔY"
            value={offsetY}
            min={-100000}
            max={100000}
            step={1}
            precision={2}
            suffix=" mm"
            onChange={(value) => setOffset('y', value)}
          />
        </Group>
        <Button
          size="compact-xs"
          variant="light"
          leftSection={<IconRuler2 size={13} />}
          onClick={() => openCalibrate(ruler.id)}
        >
          {t('ruler.calibrate')}
        </Button>
        <Button
          size="compact-xs"
          variant="light"
          color="red"
          leftSection={<IconTrash size={13} />}
          onClick={() => {
            deleteRuler(ruler.id);
            setSelectedRuler(null);
          }}
        >
          {t('common.delete')}
        </Button>
      </Stack>
    </SectionCard>
  );
}
