import { useState } from 'react';
import {
  ActionIcon,
  Button,
  ColorPicker,
  ColorSwatch,
  Group,
  Popover,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { MAX_PALETTE_SIZE, isHexColor } from '../path/colors';
import { Hint } from './Hint';

function PaletteSwatch({
  color,
  index,
  palette,
  onChange,
}: {
  color: string;
  index: number;
  palette: string[];
  onChange: (colors: string[]) => void;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [draft, setDraft] = useState(color);

  const apply = () => {
    if (!isHexColor(draft)) return;
    onChange(palette.map((item, itemIndex) => (itemIndex === index ? draft : item)));
    setOpened(false);
  };

  return (
    <Popover
      opened={opened}
      onChange={(next) => {
        setOpened(next);
        if (next) setDraft(color);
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
          onClick={() => setOpened((open) => !open)}
          style={{
            border: 'none',
            background: 'none',
            padding: 0,
            cursor: 'pointer',
            display: 'flex',
          }}
        >
          <ColorSwatch color={color} size={20} />
        </button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <ColorPicker value={draft} onChange={setDraft} format="hex" size="xs" />
          <Group justify="space-between">
            <Button
              size="compact-xs"
              variant="subtle"
              color="red"
              leftSection={<IconTrash size={12} />}
              disabled={palette.length <= 1}
              onClick={() => {
                onChange(palette.filter((_, itemIndex) => itemIndex !== index));
                setOpened(false);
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

  return (
    <div>
      <Group gap={4} wrap="nowrap" mb={4}>
        <Text size="xs">{t('tape.palette')}</Text>
        <Hint text={t('tape.paletteHint')} />
      </Group>
      <Group gap={6}>
        {palette.map((color, index) => (
          <PaletteSwatch
            key={`${index}-${color}`}
            color={color}
            index={index}
            palette={palette}
            onChange={onChange}
          />
        ))}
        <Tooltip label={t('tape.paletteAdd')} withArrow openDelay={400}>
          <ActionIcon
            size="md"
            variant="light"
            aria-label={t('tape.paletteAdd')}
            disabled={!canAdd}
            onClick={() => onChange([...palette, '#ffffff'])}
          >
            <IconPlus size={14} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </div>
  );
}
