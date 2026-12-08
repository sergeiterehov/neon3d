import { useState } from 'react';
import { Button, ColorPicker, ColorSwatch, Group, Popover, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

interface ColorSettingProps {
  label: string;
  /** Stored override; absent means the built-in or inherited colour. */
  color?: string;
  /** Colour shown when there is no override. */
  fallback: string;
  /** True when the value comes from the base colour. */
  inherited?: boolean;
  onChange: (color: string | null) => void;
}

/** Swatch that opens a colour picker, with a reset back to the default colour. */
export function ColorSetting({ label, color, fallback, inherited, onChange }: ColorSettingProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Group justify="space-between" wrap="nowrap">
      <Text size="xs">{label}</Text>
      <Group gap={6} wrap="nowrap">
        {inherited ? (
          <Text size="xs" c="dimmed">
            {t('common.inherited')}
          </Text>
        ) : null}
        <Popover opened={open} onChange={setOpen} position="bottom-end" withArrow shadow="md">
          <Popover.Target>
            <button
              type="button"
              aria-label={label}
              onClick={() => setOpen((value) => !value)}
              style={{ border: 'none', background: 'none', padding: 2, cursor: 'pointer' }}
            >
              <ColorSwatch color={color ?? fallback} size={16} />
            </button>
          </Popover.Target>
          <Popover.Dropdown>
            <Stack gap={6}>
              <ColorPicker
                size="xs"
                format="hex"
                value={color ?? fallback}
                onChange={(value) => onChange(value)}
              />
              <Button
                size="compact-xs"
                variant="light"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                {t('common.resetColor')}
              </Button>
            </Stack>
          </Popover.Dropdown>
        </Popover>
      </Group>
    </Group>
  );
}
