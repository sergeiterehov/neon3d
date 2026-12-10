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
import { activeColorId, paletteOf, paletteValue } from '../path/colors';
import { ModelSection } from '../components/inspector/ModelSection';

export function ViewportToolbar() {
  const { t } = useTranslation();
  const tool = useUIStore((state) => state.tool);
  const setTool = useUIStore((state) => state.setTool);
  const mode = useUIStore((state) => state.mode);
  const setMode = useUIStore((state) => state.setMode);
  const snapGrid = useUIStore((state) => state.snapGrid);
  const magnet = useUIStore((state) => state.magnet);
  const setSnapGrid = useUIStore((state) => state.setSnapGrid);
  const setMagnet = useUIStore((state) => state.setMagnet);
  const view = useUIStore((state) => state.view);
  const setView = useUIStore((state) => state.setView);
  const openModal = useUIStore((state) => state.openModal);
  const viewSettings = useProjectStore((state) => state.doc.view);
  const toggleLayer = useProjectStore((state) => state.toggleLayer);
  const updateView = useProjectStore((state) => state.updateView);
  const referenceOpacity = useProjectStore((state) => state.doc.reference.opacity);
  const hasReference = useProjectStore((state) => !!state.doc.reference.dataUrl);
  const setReferenceOpacity = useProjectStore((state) => state.setReferenceOpacity);
  const doc = useProjectStore((state) => state.doc);
  const palette = useMemo(() => paletteOf(doc), [doc]);
  const currentColorId = activeColorId(doc);
  const activeColor = paletteValue(doc, currentColorId) ?? '#ffffff';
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
          {toolButton('ruler', <IconRuler2 size={17} />, t('viewport.ruler'))}
          <Divider orientation="vertical" mx={2} />
          {toolButton('cut', <IconScissors size={17} />, t('viewport.cut'))}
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
                {palette.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    aria-label={entry.value}
                    onClick={() => setActiveColor(entry.id)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      cursor: 'pointer',
                      background: entry.value,
                      border: entry.id === currentColorId ? '2px solid white' : 'none',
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
              {/* In 2D the camera is always the front view; only 3D picks an angle. */}
              {mode === '3d' ? (
                <>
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
                </>
              ) : null}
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
                    checked={viewSettings.layers[key]}
                    onChange={() => toggleLayer(key)}
                  />
                ))}
                <div>
                  <Group justify="space-between">
                    <Text className="field-label">{t('viewport.overlayOpacity')}</Text>
                    <Text size="xs" c="dimmed" className="mono">
                      {Math.round(viewSettings.overlayOpacity * 100)}%
                    </Text>
                  </Group>
                  <Slider
                    size="xs"
                    min={0.1}
                    max={1}
                    step={0.01}
                    value={viewSettings.overlayOpacity}
                    onChange={(value) => updateView({ overlayOpacity: value })}
                  />
                </div>
                {hasReference ? (
                  <div>
                    <Group justify="space-between">
                      <Text className="field-label">{t('viewport.referenceOpacity')}</Text>
                      <Text size="xs" c="dimmed" className="mono">
                        {Math.round(referenceOpacity * 100)}%
                      </Text>
                    </Group>
                    <Slider
                      size="xs"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={referenceOpacity}
                      onChange={setReferenceOpacity}
                    />
                  </div>
                ) : null}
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
