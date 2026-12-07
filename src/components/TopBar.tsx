import { useRef } from 'react';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Loader,
  Menu,
  Text,
  TextInput,
  ThemeIcon,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconArrowBackUp,
  IconVectorBezier2,
  IconArrowForwardUp,
  IconChevronDown,
  IconDeviceDesktop,
  IconDeviceFloppy,
  IconDownload,
  IconFilePlus,
  IconFolderOpen,
  IconHelpCircle,
  IconLanguage,
  IconMoon,
  IconSun,
  IconBulbFilled,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { createDefaultProject } from '../lib/defaults';
import { readProjectFile, saveProjectFile } from '../lib/projectFile';
import { setLanguage } from '../i18n';
import i18n from '../i18n';

export function TopBar() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const undo = useProjectStore((state) => state.undo);
  const redo = useProjectStore((state) => state.redo);
  const replaceDoc = useProjectStore((state) => state.replaceDoc);
  const canUndo = useProjectStore((state) => state.past.length > 0);
  const canRedo = useProjectStore((state) => state.future.length > 0);
  const openModal = useUIStore((state) => state.openModal);
  const occtReady = useModelStore((state) => state.occtReady);
  const building = useModelStore((state) => state.building);
  const progress = useModelStore((state) => state.progress);
  const error = useModelStore((state) => state.error);
  const buildMs = useModelStore((state) => state.lastBuildMs);
  const buildKey = useModelStore((state) => state.buildKey);
  const { setColorScheme } = useMantineColorScheme();
  const computed = useComputedColorScheme('dark');
  const fileInput = useRef<HTMLInputElement>(null);

  const commitName = (value: string) => {
    const next = value.trim() || t('topbar.untitled');
    if (next === doc.name) return;
    commit((draft) => {
      draft.name = next;
    });
  };

  const newProject = () => {
    if (!window.confirm(t('topbar.newConfirm'))) return;
    replaceDoc(createDefaultProject());
    notifications.show({ message: t('notifications.opened'), color: 'teal' });
  };

  const openProject = async (file: File | undefined) => {
    if (!file) return;
    try {
      const next = await readProjectFile(file);
      replaceDoc(next);
      notifications.show({ message: t('notifications.opened'), color: 'teal' });
    } catch {
      notifications.show({ message: t('notifications.invalidProject'), color: 'red' });
    }
  };

  const saveProject = () => {
    saveProjectFile(doc);
    notifications.show({ message: t('notifications.projectDownloaded'), color: 'teal' });
  };

  const language = i18n.language.startsWith('ru') ? 'ru' : 'en';

  return (
    <Group h="100%" px="sm" gap="sm" wrap="nowrap" justify="space-between">
      <Group gap="sm" wrap="nowrap">
        <ThemeIcon
          size={30}
          radius="md"
          variant="gradient"
          gradient={{ from: 'teal', to: 'cyan', deg: 135 }}
        >
          <IconBulbFilled size={18} />
        </ThemeIcon>
        <Box visibleFrom="sm">
          <Text fw={700} size="sm" lh={1.1}>
            {t('app.name')}
          </Text>
          <Text fz={10} c="dimmed" lh={1.1}>
            {t('app.tagline')}
          </Text>
        </Box>

        <Divider orientation="vertical" mx={2} />

        <Menu position="bottom-start" withArrow width={220}>
          <Menu.Target>
            <Button size="compact-sm" variant="subtle" rightSection={<IconChevronDown size={14} />}>
              {t('topbar.file')}
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item leftSection={<IconFilePlus size={15} />} onClick={newProject}>
              {t('topbar.newProject')}
            </Menu.Item>
            <Menu.Item
              leftSection={<IconFolderOpen size={15} />}
              onClick={() => fileInput.current?.click()}
            >
              {t('topbar.openProject')}
            </Menu.Item>
            <Menu.Item
              leftSection={<IconVectorBezier2 size={15} />}
              onClick={() => openModal('import')}
            >
              {t('topbar.importSvg')}
            </Menu.Item>
            <Menu.Item leftSection={<IconDeviceFloppy size={15} />} onClick={saveProject}>
              {t('topbar.saveProject')}
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item leftSection={<IconDownload size={15} />} onClick={() => openModal('export')}>
              {t('topbar.export')}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>

        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            void openProject(event.currentTarget.files?.[0]);
            event.currentTarget.value = '';
          }}
        />

        <Tooltip label={t('topbar.undo')} withArrow>
          <ActionIcon variant="subtle" size="md" disabled={!canUndo} onClick={undo} aria-label={t('topbar.undo')}>
            <IconArrowBackUp size={17} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t('topbar.redo')} withArrow>
          <ActionIcon variant="subtle" size="md" disabled={!canRedo} onClick={redo} aria-label={t('topbar.redo')}>
            <IconArrowForwardUp size={17} />
          </ActionIcon>
        </Tooltip>

        <TextInput
          key={doc.name}
          size="xs"
          variant="filled"
          defaultValue={doc.name}
          onBlur={(event) => commitName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          aria-label={t('topbar.projectName')}
          w={190}
          visibleFrom="md"
        />
      </Group>

      <Group gap={8} wrap="nowrap">
        <Badge
          variant="light"
          color={error ? 'red' : building || !occtReady ? 'yellow' : 'teal'}
          leftSection={
            building || !occtReady ? (
              <Loader size={10} color="yellow" />
            ) : (
              <Box w={6} h={6} style={{ borderRadius: 999, background: 'currentColor' }} />
            )
          }
          visibleFrom="sm"
        >
          {error
            ? t('model.failed')
            : !occtReady
              ? t('model.waiting')
              : building
                ? `${t('model.building')} ${Math.round(progress * 100)}%`
                : buildKey
                  ? `${t('model.ready')}${buildMs ? ` · ${(buildMs / 1000).toFixed(1)} ${t('units.sec')}` : ''}`
                  : t('model.notBuilt')}
        </Badge>

        <Menu position="bottom-end" withArrow>
          <Menu.Target>
            <ActionIcon variant="subtle" aria-label={t('topbar.language')}>
              <IconLanguage size={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>{t('topbar.language')}</Menu.Label>
            <Menu.Item onClick={() => setLanguage('ru')} fw={language === 'ru' ? 700 : 400}>
              Русский
            </Menu.Item>
            <Menu.Item onClick={() => setLanguage('en')} fw={language === 'en' ? 700 : 400}>
              English
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>

        <Menu position="bottom-end" withArrow>
          <Menu.Target>
            <ActionIcon variant="subtle" aria-label={t('topbar.theme')}>
              {computed === 'dark' ? <IconMoon size={18} /> : <IconSun size={18} />}
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>{t('topbar.theme')}</Menu.Label>
            <Menu.Item leftSection={<IconSun size={15} />} onClick={() => setColorScheme('light')}>
              {t('topbar.themeLight')}
            </Menu.Item>
            <Menu.Item leftSection={<IconMoon size={15} />} onClick={() => setColorScheme('dark')}>
              {t('topbar.themeDark')}
            </Menu.Item>
            <Menu.Item leftSection={<IconDeviceDesktop size={15} />} onClick={() => setColorScheme('auto')}>
              {t('topbar.themeAuto')}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>

        <Tooltip label={t('topbar.help')} withArrow>
          <ActionIcon variant="subtle" aria-label={t('topbar.help')} onClick={() => openModal('help')}>
            <IconHelpCircle size={18} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}
