import { ColorSwatch, Menu, SimpleGrid } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { PaletteColor } from '../types/project';

interface PaletteColorControlProps {
  /** Palette entry the path uses; absent means it follows the active one. */
  colorId?: string;
  effective: string;
  palette: PaletteColor[];
  clone: boolean;
  onChange: (colorId: string | null) => void;
}

export function PaletteColorControl({
  colorId,
  effective,
  palette,
  clone,
  onChange,
}: PaletteColorControlProps) {
  const { t } = useTranslation();
  const current = colorId;
  const label = clone ? (colorId ? t('path.colorOwn') : t('path.colorInherited')) : t('path.color');

  return (
    <Menu position="bottom-end" withArrow shadow="md" withinPortal closeOnItemClick>
      <Menu.Target>
        <button
          type="button"
          title={label}
          aria-label={t('path.color')}
          onClick={(event) => event.stopPropagation()}
          style={{
            border: 'none',
            background: 'none',
            padding: 2,
            cursor: 'pointer',
            display: 'flex',
          }}
        >
          <ColorSwatch color={effective} size={14} />
        </button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{label}</Menu.Label>
        <SimpleGrid cols={6} spacing={4} p={4}>
          {palette.map((entry) => {
            const active = current === entry.id;
            return (
              <Menu.Item
                key={entry.id}
                aria-label={entry.value}
                onClick={() => onChange(entry.id)}
                p={3}
                style={{
                  width: 30,
                  height: 30,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 999,
                  outline: active ? '2px solid var(--mantine-color-teal-5)' : undefined,
                  outlineOffset: 1,
                }}
              >
                <ColorSwatch color={entry.value} size={20}>
                  {active ? <IconCheck size={10} color="#fff" /> : null}
                </ColorSwatch>
              </Menu.Item>
            );
          })}
        </SimpleGrid>
        {clone && colorId ? (
          <Menu.Item onClick={() => onChange(null)}>{t('path.inheritColor')}</Menu.Item>
        ) : null}
        {!clone && colorId ? (
          <Menu.Item onClick={() => onChange(null)}>{t('path.resetColor')}</Menu.Item>
        ) : null}
      </Menu.Dropdown>
    </Menu>
  );
}
