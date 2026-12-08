import { useMemo, type ReactNode } from 'react';
import {
  ActionIcon,
  Button,
  Checkbox,
  Divider,
  Group,
  Menu,
  Paper,
  Popover,
  SegmentedControl,
  Slider,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import {
  IconAngle,
  IconCamera,
  IconDownload,
  IconFocusCentered,
  IconGridDots,
  IconMagnet,
  IconPencil,
  IconPointer2,
  IconRuler2,
  IconScissors,
  IconStack2,
  IconVectorBezierArc,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { normalizePalette } from '../path/colors';
import { ModelSection } from '../components/inspector/ModelSection';

export function ViewportToolbar() {
  const { t } = useTranslation();
  const tool = useUIStore((state) => state.tool);
  const setTool = useUIStore((state) => state.setTool);
  const mode = useUIStore((state) => state.mode);
  const setMode = useUIStore((state) => state.setMode);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);
  const setOverlayOpacity = useUIStore((state) => state.setOverlayOpacity);
  const snapGrid = useUIStore((state) => state.snapGrid);
  const snapAngle = useUIStore((state) => state.snapAngle);
  const magnet = useUIStore((state) => state.magnet);
  const setSnapGrid = useUIStore((state) => state.setSnapGrid);
  const setSnapAngle = useUIStore((state) => state.setSnapAngle);
  const setMagnet = useUIStore((state) => state.setMagnet);
  const view = useUIStore((state) => state.view);
  const setView = useUIStore((state) => state.setView);
  const show = useUIStore((state) => state.show);
  const toggleShow = useUIStore((state) => state.toggleShow);
  const openModal = useUIStore((state) => state.openModal);
  const storedPalette = useProjectStore((state) => state.doc.tape.palette);
  const palette = useMemo(() => normalizePalette(storedPalette), [storedPalette]);
  const activeColor = useProjectStore((state) => state.doc.tape.activeColor);
  const setActiveColor = useProjectStore((state) => state.setActiveColor);

  const toolButton = (
    value: 'select' | 'pen' | 'arc' | 'cut' | 'ruler',
    icon: ReactNode,
    label: string,
  ) => (
    <Tooltip label={label} withArrow openDelay={250} key={value}>
      <ActionIcon
        variant={tool === value ? 'filled' : 'subtle'}
        color={tool === value ? 'teal' : 'gray'}
        size="md"
        aria-label={label}
        onClick={() => setTool(value)}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  );

  const snapButton = (
    active: boolean,
    label: string,
    icon: ReactNode,
    onClick: () => void,
  ) => (
    <Tooltip label={label} withArrow openDelay={250}>
      <ActionIcon
        size="md"
        variant={active ? 'light' : 'subtle'}
        color={active ? 'teal' : 'gray'}
        aria-label={label}
        onClick={onClick}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  );

  return (
    <>
      <div className="overlay overlay-top-left">
        <Paper className="glass viewport-toolbar">
          <SegmentedControl
            size="xs"
            value={mode}
            onChange={(value) => setMode(value as '2d' | '3d')}
            data={[
              { value: '2d', label: '2D' },
              { value: '3d', label: '3D' },
            ]}
          />
          <Divider orientation="vertical" mx={2} />
          {toolButton('select', <IconPointer2 size={17} />, t('viewport.select'))}
          {toolButton('pen', <IconPencil size={17} />, t('viewport.pen'))}
          {toolButton('arc', <IconVectorBezierArc size={17} />, t('viewport.arc'))}
          {toolButton('cut', <IconScissors size={17} />, t('viewport.cut'))}
          {toolButton('ruler', <IconRuler2 size={17} />, t('viewport.ruler'))}
          <Divider orientation="vertical" mx={2} />
          <Popover position="bottom" withArrow shadow="md" withinPortal>
            <Popover.Target>
              <Tooltip label={t('viewport.color')} withArrow openDelay={250}>
                <ActionIcon size="md" variant="subtle" aria-label={t('viewport.color')}>
                  <span
                    style={{
                      display: 'block',
                      width: 16,
                      height: 16,
                      borderRadius: 999,
                      background: activeColor,
                      boxShadow: '0 0 0 1px rgba(255,255,255,0.35)',
                    }}
                  />
                </ActionIcon>
              </Tooltip>
            </Popover.Target>
            <Popover.Dropdown>
              <Group gap={6}>
                {palette.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={color}
                    onClick={() => setActiveColor(color)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      cursor: 'pointer',
                      background: color,
                      border: color === activeColor ? '2px solid white' : 'none',
                    }}
                  />
                ))}
              </Group>
            </Popover.Dropdown>
          </Popover>
          <Divider orientation="vertical" mx={2} />
          {snapButton(snapGrid, t('viewport.snapGrid'), <IconGridDots size={17} />, () =>
            setSnapGrid(!snapGrid),
          )}
          {snapButton(snapAngle, t('viewport.snapAngle'), <IconAngle size={17} />, () =>
            setSnapAngle(!snapAngle),
          )}
          {snapButton(magnet, t('viewport.magnet'), <IconMagnet size={17} />, () =>
            setMagnet(!magnet),
          )}
        </Paper>
      </div>

      <div className="overlay overlay-top-right">
        <Paper className="glass viewport-toolbar">
          <Menu position="bottom-end" withArrow>
            <Menu.Target>
              <Tooltip label={t('viewport.fit')} withArrow openDelay={250}>
                <ActionIcon size="md" variant="subtle" aria-label={t('viewport.fit')}>
                  <IconCamera size={17} />
                </ActionIcon>
              </Tooltip>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => setView('front')} fw={view === 'front' ? 700 : 400}>
                {t('viewport.front')}
              </Menu.Item>
              <Menu.Item onClick={() => setView('top')} fw={view === 'top' ? 700 : 400}>
                {t('viewport.top')}
              </Menu.Item>
              <Menu.Item onClick={() => setView('iso')} fw={view === 'iso' ? 700 : 400}>
                {t('viewport.iso')}
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                leftSection={<IconFocusCentered size={14} />}
                onClick={() => setView(view)}
              >
                {t('viewport.fit')}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
          <Divider orientation="vertical" mx={2} />
          <Popover position="bottom-end" withArrow shadow="md" width={268}>
            <Popover.Target>
              <Tooltip label={t('viewport.showBase')} withArrow openDelay={250}>
                <ActionIcon size="md" variant="subtle" aria-label={t('viewport.showBase')}>
                  <IconStack2 size={17} />
                </ActionIcon>
              </Tooltip>
            </Popover.Target>
            <Popover.Dropdown>
              <Stack gap={8}>
                <Text className="section-title">{t('viewport.display')}</Text>
                <ModelSection variant="plain" />
                <Divider />
                {(
                  [
                    ['grid', t('viewport.grid')],
                    ['guides', t('viewport.guides')],
                    ['reference', t('viewport.reference')],
                    ['path', t('viewport.path')],
                    ['baseContour', t('viewport.baseContour')],
                    ['channelContour', t('viewport.channelContour')],
                    ['overlaps', t('viewport.overlaps')],
                    ['tape', t('viewport.tape')],
                    ['glow', t('viewport.glow')],
                    ['cutMarks', t('viewport.cutMarks')],
                    ['rulers', t('viewport.rulers')],
                    ['holes', t('viewport.holes')],
                  ] as const
                ).map(([key, label]) => (
                  <Checkbox
                    key={key}
                    size="xs"
                    label={label}
                    checked={show[key]}
                    onChange={() => toggleShow(key)}
                  />
                ))}
                <div>
                  <Group justify="space-between">
                    <Text size="xs">{t('viewport.overlayOpacity')}</Text>
                    <Text size="xs" c="dimmed" className="mono">
                      {Math.round(overlayOpacity * 100)}%
                    </Text>
                  </Group>
                  <Slider
                    size="xs"
                    min={0.1}
                    max={1}
                    step={0.01}
                    value={overlayOpacity}
                    onChange={setOverlayOpacity}
                  />
                </div>
                <Divider />
                <Button
                  size="compact-xs"
                  variant="light"
                  leftSection={<IconDownload size={13} />}
                  onClick={() => openModal('import')}
                >
                  SVG
                </Button>
              </Stack>
            </Popover.Dropdown>
          </Popover>
        </Paper>
      </div>
    </>
  );
}
