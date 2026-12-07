import { ColorSwatch, Menu, SimpleGrid } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

interface PaletteColorControlProps {
  color?: string;
  inherited?: string;
  effective: string;
  palette: string[];
  clone: boolean;
  onChange: (color: string | null) => void;
}

export function PaletteColorControl({
  color,
  inherited,
  effective,
  palette,
  clone,
  onChange,
}: PaletteColorControlProps) {
  const { t } = useTranslation();
  const current = color ?? inherited;
  const label = clone ? (color ? t('path.colorOwn') : t('path.colorInherited')) : t('path.color');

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
          {palette.map((swatch) => {
            const active = current?.toLowerCase() === swatch.toLowerCase();
            return (
              <Menu.Item
                key={swatch}
                aria-label={swatch}
                onClick={() => onChange(swatch)}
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
                <ColorSwatch color={swatch} size={20}>
                  {active ? <IconCheck size={10} color="#fff" /> : null}
                </ColorSwatch>
              </Menu.Item>
            );
          })}
        </SimpleGrid>
        {clone && color ? (
          <Menu.Item onClick={() => onChange(null)}>{t('path.inheritColor')}</Menu.Item>
        ) : null}
        {!clone && color ? (
          <Menu.Item onClick={() => onChange(null)}>{t('path.resetColor')}</Menu.Item>
        ) : null}
      </Menu.Dropdown>
    </Menu>
  );
}
