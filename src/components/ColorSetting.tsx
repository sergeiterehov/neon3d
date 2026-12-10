import { useState } from 'react';
import { Button, ColorPicker, ColorSwatch, Group, Popover, Stack, Text, Tooltip } from '@mantine/core';
import { useTranslation } from 'react-i18next';

interface ColorSettingProps {
  label: string;
  /** Stored override; absent means the built-in or inherited colour. */
  color?: string;
  /** Colour shown when there is no override. */
  fallback: string;
  /** True when the value comes from the base colour. */
  inherited?: boolean;
  /** Header placement: the label becomes a tooltip instead of a visible caption. */
  compact?: boolean;
  onChange: (color: string | null) => void;
}

/** Swatch that opens a colour picker, with a reset back to the default colour. */
export function ColorSetting({
  label,
  color,
  fallback,
  inherited,
  compact,
  onChange,
}: ColorSettingProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  const swatch = (
    <button
      type="button"
      aria-label={label}
      onClick={() => setOpen((value) => !value)}
      style={{ border: 'none', background: 'none', padding: 2, cursor: 'pointer' }}
    >
      <ColorSwatch color={color ?? fallback} size={compact ? 18 : 16} />
    </button>
  );

  const control = (
    <Popover opened={open} onChange={setOpen} position="bottom-end" withArrow shadow="md">
      <Popover.Target>
        {compact ? (
          <Tooltip label={label} withArrow openDelay={300}>
            {swatch}
          </Tooltip>
        ) : (
          swatch
        )}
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
  );

  if (compact) return control;

  return (
    <Group justify="space-between" wrap="nowrap">
      <Text className="field-label">{label}</Text>
      <Group gap={6} wrap="nowrap">
        {inherited ? (
          <Text size="xs" c="dimmed">
            {t('common.inherited')}
          </Text>
        ) : null}
        {control}
      </Group>
    </Group>
  );
}
