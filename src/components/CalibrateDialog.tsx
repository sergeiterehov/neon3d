import { useState } from 'react';
import { Button, Group, Modal, NumberInput, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';

/** Set the real length of a ruler and scale the whole drawing by that factor. */
export function CalibrateDialog() {
  const { t } = useTranslation();
  const rulerId = useUIStore((state) => state.calibrateRulerId);
  const closeModal = useUIStore((state) => state.closeModal);
  const rulers = useProjectStore((state) => state.doc.rulers);
  const ruler = rulers.find((item) => item.id === rulerId);
  const calibrateRuler = useProjectStore((state) => state.calibrateRuler);
  const current = ruler ? Math.hypot(ruler.b.x - ruler.a.x, ruler.b.y - ruler.a.y) : 0;
  const [value, setValue] = useState<string>(current > 0 ? current.toFixed(1) : '');

  const apply = () => {
    const parsed = Number.parseFloat(String(value).replace(',', '.'));
    if (!ruler || !Number.isFinite(parsed) || parsed <= 0) return;
    calibrateRuler(ruler.id, parsed);
    closeModal();
  };

  return (
    <Modal opened onClose={closeModal} title={t('ruler.calibrate')} size="sm" centered>
      <Stack gap="sm">
        <Text size="xs" c="dimmed">
          {t('ruler.calibrateHint')}
        </Text>
        <Text size="xs">
          {t('ruler.currentLength')}: <b>{current.toFixed(2)} mm</b>
        </Text>
        <NumberInput
          size="xs"
          label={t('ruler.realLength')}
          value={value}
          onChange={(next) => setValue(next === '' ? '' : String(next))}
          min={0.01}
          max={100000}
          decimalScale={2}
          suffix=" mm"
          data-autofocus
          onKeyDown={(event) => {
            if (event.key === 'Enter') apply();
          }}
        />
        <Group justify="flex-end" gap="xs">
          <Button size="xs" variant="light" onClick={closeModal}>
            {t('common.cancel')}
          </Button>
          <Button size="xs" onClick={apply}>
            {t('ruler.apply')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
