import { useState } from 'react';
import {
  ActionIcon,
  Box,
  Button,
  ColorPicker,
  ColorSwatch,
  Group,
  Menu,
  Popover,
  SimpleGrid,
  Stack,
  Tooltip,
} from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { MAX_PALETTE_SIZE, isHexColor, paletteOf } from '../path/colors';
import { useProjectStore } from '../store/projectStore';
import type { PaletteColor } from '../types/project';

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
  entry,
  palette,
  opened,
  onOpenChange,
}: {
  entry: PaletteColor;
  palette: PaletteColor[];
  opened: boolean;
  onOpenChange: (opened: boolean) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(entry.value);
  const setPaletteColor = useProjectStore((state) => state.setPaletteColor);
  const removePaletteColor = useProjectStore((state) => state.removePaletteColor);
  const others = palette.filter((item) => item.id !== entry.id);

  const apply = () => {
    if (!isHexColor(draft)) return;
    setPaletteColor(entry.id, draft);
    onOpenChange(false);
  };

  return (
    <Popover
      opened={opened}
      onChange={(next) => {
        if (next) setDraft(entry.value);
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
          aria-label={`${t('tape.palette')} ${entry.value}`}
          onClick={() => onOpenChange(!opened)}
          style={{
            border: 'none',
            background: 'none',
            padding: 0,
            cursor: 'pointer',
            display: 'flex',
          }}
        >
          <ColorSwatch color={entry.value} size={SWATCH} />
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
            {others.length > 0 ? (
              <Menu position="top-start" withArrow shadow="md" withinPortal>
                <Menu.Target>
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    color="red"
                    leftSection={<IconTrash size={12} />}
                  >
                    {t('tape.paletteRemove')}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>{t('tape.paletteReplaceWith')}</Menu.Label>
                  <SimpleGrid cols={6} spacing={4} p={4}>
                    {others.map((other) => (
                      <Menu.Item
                        key={other.id}
                        aria-label={other.value}
                        onClick={() => {
                          removePaletteColor(entry.id, other.id);
                          onOpenChange(false);
                        }}
                        p={3}
                        style={{
                          width: 30,
                          height: 30,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <ColorSwatch color={other.value} size={20} />
                      </Menu.Item>
                    ))}
                  </SimpleGrid>
                </Menu.Dropdown>
              </Menu>
            ) : (
              <Button size="compact-xs" variant="subtle" disabled>
                {t('tape.paletteRemove')}
              </Button>
            )}
            <Button size="compact-xs" onClick={apply}>
              {t('common.apply')}
            </Button>
          </Group>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

export function PaletteEditor() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const addPaletteColor = useProjectStore((state) => state.addPaletteColor);
  const palette = paletteOf(doc);
  const canAdd = palette.length < MAX_PALETTE_SIZE;
  // The swatch that was just added (or clicked) opens straight away for tuning.
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <Group gap={6}>
      {palette.map((entry) => (
        <PaletteSwatch
          key={entry.id}
          entry={entry}
          palette={palette}
          opened={openId === entry.id}
          onOpenChange={(opened) => setOpenId(opened ? entry.id : null)}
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
            // Start from a colour that is not in the palette yet.
            const next = PRESETS.find((preset) => !palette.some((entry) => entry.value === preset));
            const id = addPaletteColor(next ?? '#ffffff');
            if (id) setOpenId(id);
          }}
        >
          <IconPlus size={13} />
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}
