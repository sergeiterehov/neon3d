import { useState } from 'react';
import {
  ActionIcon,
  Box,
  Button,
  ColorPicker,
  ColorSwatch,
  Group,
  Popover,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { MAX_PALETTE_SIZE, isHexColor } from '../path/colors';

/** Bright tube colours offered next to the picker. */
const PRESETS = [
  '#ff2d2d',
  '#ff7a1a',
  '#ffd400',
  '#a8ff00',
  '#2ee65b',
  '#00e5c0',
  '#00d9ff',
  '#3b82f6',
  '#7c4dff',
  '#d946ef',
  '#ff4fa3',
  '#ffffff',
];

const SWATCH = 20;

function PaletteSwatch({
  color,
  index,
  palette,
  opened,
  onOpenChange,
  onChange,
}: {
  color: string;
  index: number;
  palette: string[];
  opened: boolean;
  onOpenChange: (opened: boolean) => void;
  onChange: (colors: string[]) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(color);

  const apply = () => {
    if (!isHexColor(draft)) return;
    onChange(palette.map((item, itemIndex) => (itemIndex === index ? draft : item)));
    onOpenChange(false);
  };

  return (
    <Popover
      opened={opened}
      onChange={(next) => {
        if (next) setDraft(color);
        onOpenChange(next);
      }}
      position="bottom-start"
      withArrow
      shadow="md"
      withinPortal
    >
      <Popover.Target>
        <button
          type="button"
          aria-label={`${t('tape.palette')} ${index + 1}`}
          onClick={() => onOpenChange(!opened)}
          style={{
            border: 'none',
            background: 'none',
            padding: 0,
            cursor: 'pointer',
            display: 'flex',
          }}
        >
          <ColorSwatch color={color} size={SWATCH} />
        </button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <ColorPicker value={draft} onChange={setDraft} format="hex" size="xs" />
          <SimpleGrid cols={6} spacing={4}>
            {PRESETS.map((preset) => (
              <Box
                key={preset}
                component="button"
                type="button"
                aria-label={preset}
                onClick={() => setDraft(preset)}
                style={{
                  display: 'flex',
                  border: 'none',
                  background: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  outline:
                    draft.toLowerCase() === preset.toLowerCase()
                      ? '2px solid var(--mantine-color-teal-5)'
                      : undefined,
                  outlineOffset: 2,
                  borderRadius: 4,
                }}
              >
                <ColorSwatch color={preset} size={18} />
              </Box>
            ))}
          </SimpleGrid>
          <Group justify="space-between">
            <Button
              size="compact-xs"
              variant="subtle"
              color="red"
              leftSection={<IconTrash size={12} />}
              disabled={palette.length <= 1}
              onClick={() => {
                onChange(palette.filter((_, itemIndex) => itemIndex !== index));
                onOpenChange(false);
              }}
            >
              {t('tape.paletteRemove')}
            </Button>
            <Button size="compact-xs" onClick={apply}>
              {t('common.apply')}
            </Button>
          </Group>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

export function PaletteEditor({
  palette,
  onChange,
}: {
  palette: string[];
  onChange: (colors: string[]) => void;
}) {
  const { t } = useTranslation();
  const canAdd = palette.length < MAX_PALETTE_SIZE;
  // The swatch that was just added opens straight away for tuning.
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div>
      <Text size="xs" mb={4}>
        {t('tape.palette')}
      </Text>
      <Group gap={6}>
        {palette.map((color, index) => (
          <PaletteSwatch
            key={`${index}-${color}`}
            color={color}
            index={index}
            palette={palette}
            opened={openIndex === index}
            onOpenChange={(opened) => setOpenIndex(opened ? index : null)}
            onChange={onChange}
          />
        ))}
        <Tooltip label={t('tape.paletteAdd')} withArrow openDelay={400}>
          <ActionIcon
            size={SWATCH}
            radius={999}
            variant="subtle"
            aria-label={t('tape.paletteAdd')}
            disabled={!canAdd}
            onClick={() => {
              onChange([...palette, '#ffffff']);
              setOpenIndex(palette.length);
            }}
          >
            <IconPlus size={13} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </div>
  );
}
