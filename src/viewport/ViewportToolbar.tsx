import type { ReactNode } from 'react';
import {
  ActionIcon,
  Button,
  Divider,
  Group,
  Menu,
  Paper,
  Popover,
  SegmentedControl,
  Slider,
  Stack,
  Switch,
  Text,
  Tooltip,
} from '@mantine/core';
import {
  IconAngle,
  IconCamera,
  IconCircleOff,
  IconDownload,
  IconFocusCentered,
  IconGridDots,
  IconHandMove,
  IconMagnet,
  IconPencil,
  IconPointer2,
  IconStack2,
  IconVectorBezier2,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';

export function ViewportToolbar() {
  const { t } = useTranslation();
  const tool = useUIStore((state) => state.tool);
  const setTool = useUIStore((state) => state.setTool);
  const mode = useUIStore((state) => state.mode);
  const setMode = useUIStore((state) => state.setMode);
  const modelOpacity = useUIStore((state) => state.modelOpacity);
  const setModelOpacity = useUIStore((state) => state.setModelOpacity);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);
  const setOverlayOpacity = useUIStore((state) => state.setOverlayOpacity);
  const resetArc = useUIStore((state) => state.resetArc);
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
  const baseDisplay = useUIStore((state) => state.baseDisplay);
  const frameDisplay = useUIStore((state) => state.frameDisplay);
  const setBaseDisplay = useUIStore((state) => state.setBaseDisplay);
  const setFrameDisplay = useUIStore((state) => state.setFrameDisplay);
  const showEdges = useUIStore((state) => state.showEdges);
  const setShowEdges = useUIStore((state) => state.setShowEdges);
  const explode = useUIStore((state) => state.explode);
  const setExplode = useUIStore((state) => state.setExplode);
  const openModal = useUIStore((state) => state.openModal);

  const toolButton = (
    value: 'select' | 'pen' | 'arc' | 'pan',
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
          {toolButton('arc', <IconVectorBezier2 size={17} />, t('viewport.arc'))}
          {toolButton('pan', <IconHandMove size={17} />, t('viewport.pan'))}
          <Tooltip label={t('viewport.deselect')} withArrow openDelay={250}>
            <ActionIcon
              size="md"
              variant="subtle"
              aria-label={t('viewport.deselect')}
              onClick={() => {
                resetArc();
                useProjectStore.getState().clearSelection();
              }}
            >
              <IconCircleOff size={17} />
            </ActionIcon>
          </Tooltip>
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
                <Text className="section-title">{t('viewport.showBase')}</Text>
                <SegmentedControl
                  size="xs"
                  value={baseDisplay}
                  onChange={(value) => setBaseDisplay(value as 'solid' | 'ghost' | 'hidden')}
                  data={[
                    { value: 'solid', label: t('common.solid') },
                    { value: 'ghost', label: t('common.ghost') },
                    { value: 'hidden', label: t('common.hidden') },
                  ]}
                />
                <SegmentedControl
                  size="xs"
                  value={frameDisplay}
                  onChange={(value) => setFrameDisplay(value as 'solid' | 'ghost' | 'hidden')}
                  data={[
                    { value: 'solid', label: t('common.solid') },
                    { value: 'ghost', label: t('common.ghost') },
                    { value: 'hidden', label: t('common.hidden') },
                  ]}
                />
                <Divider />
                {(
                  [
                    ['grid', t('viewport.grid')],
                    ['guides', t('viewport.guides')],
                    ['reference', t('viewport.reference')],
                    ['path', t('viewport.path')],
                    ['baseContour', t('viewport.baseContour')],
                    ['channelContour', t('viewport.channelContour')],
                    ['cutMarks', t('viewport.cutMarks')],
                    ['holes', t('viewport.holes')],
                  ] as const
                ).map(([key, label]) => (
                  <Group justify="space-between" key={key}>
                    <Text size="xs">{label}</Text>
                    <Switch size="xs" checked={show[key]} onChange={() => toggleShow(key)} />
                  </Group>
                ))}
                <Group justify="space-between">
                  <Text size="xs">{t('model.showEdges')}</Text>
                  <Switch
                    size="xs"
                    checked={showEdges}
                    onChange={(event) => setShowEdges(event.currentTarget.checked)}
                  />
                </Group>
                <div>
                  <Group justify="space-between">
                    <Text size="xs">{t('model.opacity')}</Text>
                    <Text size="xs" c="dimmed" className="mono">
                      {Math.round(modelOpacity * 100)}%
                    </Text>
                  </Group>
                  <Slider
                    size="xs"
                    min={0.1}
                    max={1}
                    step={0.01}
                    value={modelOpacity}
                    onChange={setModelOpacity}
                  />
                </div>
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
                <div>
                  <Group justify="space-between">
                    <Text size="xs">{t('model.explode')}</Text>
                    <Text size="xs" c="dimmed" className="mono">
                      {Math.round(explode * 100)}%
                    </Text>
                  </Group>
                  <Slider
                    size="xs"
                    min={0}
                    max={1}
                    step={0.01}
                    value={explode}
                    onChange={setExplode}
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
