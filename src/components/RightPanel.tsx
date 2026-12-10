import { useMemo, type ReactNode } from 'react';
import { Badge, ScrollArea, Tabs, Tooltip } from '@mantine/core';
import {
  IconBox,
  IconBulb,
  IconCircleCheck,
  IconFrame,
  IconPuzzle,
  IconRoute,
  IconRuler2,
  IconScissors,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { WorkAreaSection } from './sections/WorkAreaSection';
import { ReferenceSection } from './sections/ReferenceSection';
import { TapeSection } from './sections/TapeSection';
import { TapeUsageSection } from './sections/TapeUsageSection';
import { TapeRoutingSection } from './sections/TapeRoutingSection';
import { BaseSection } from './sections/BaseSection';
import { FrameSection } from './sections/FrameSection';
import { ProfileSection } from './sections/ProfileSection';
import { CutSettingsSection } from './sections/CutSettingsSection';
import { CutInspector } from './inspector/CutInspector';
import { PathInspector } from './sections/PathInspector';
import { RulerSection } from './sections/RulerSection';
import { ChecksSection } from './inspector/ChecksSection';
import { usePlanStore } from '../store/planStore';
import { useModelStore } from '../store/modelStore';
import { useProjectStore } from '../store/projectStore';
import { useUIStore, type RightTab } from '../store/uiStore';

export function RightPanel() {
  const { t } = useTranslation();
  const tab = useUIStore((state) => state.rightTab);
  const setTab = useUIStore((state) => state.setRightTab);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const selectedRulerId = useUIStore((state) => state.selectedRulerId);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const plan = usePlanStore((state) => state.plan);
  const workerWarnings = useModelStore((state) => state.warnings);

  const warnings = useMemo(() => {
    const all = [...(plan?.checks ?? []), ...workerWarnings];
    const seen = new Set<string>();
    const unique = [];
    for (const warning of all) {
      const key = `${warning.code}:${warning.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(warning);
    }
    return unique;
  }, [plan?.checks, workerWarnings]);
  const errors = warnings.filter((warning) => warning.severity === 'error').length;
  const warns = warnings.filter((warning) => warning.severity === 'warning').length;

  const hasPathSelection = selectedPathIds.length > 0 || selectedGroupIds.length > 0;
  const groupOnly = selectedGroupIds.length === 1 && selectedPathIds.length === 0;

  const tabs: { value: RightTab; icon: ReactNode; label: string; badge?: ReactNode }[] = [
    { value: 'workArea', icon: <IconFrame size={17} />, label: t('sections.workArea') },
    { value: 'tape', icon: <IconBulb size={17} />, label: t('sections.tape') },
    { value: 'model', icon: <IconBox size={17} />, label: t('sections.model') },
    { value: 'cut', icon: <IconPuzzle size={17} />, label: t('cut.title') },
    ...(selectedCutId
      ? [
          {
            value: 'seam' as RightTab,
            icon: <IconScissors size={17} />,
            label: t('cut.settings'),
          },
        ]
      : []),
    ...(selectedRulerId
      ? [
          {
            value: 'ruler' as RightTab,
            icon: <IconRuler2 size={17} />,
            label: t('sections.ruler'),
          },
        ]
      : []),
    ...(hasPathSelection
      ? [
          {
            value: 'path' as RightTab,
            icon: <IconRoute size={17} />,
            label: groupOnly ? t('sections.group') : t('sections.path'),
          },
        ]
      : []),
    {
      value: 'checks',
      icon: <IconCircleCheck size={17} />,
      label: t('sections.checks'),
      badge:
        errors > 0 ? (
          <Badge size="xs" color="red" variant="filled" px={4}>
            {errors}
          </Badge>
        ) : warns > 0 ? (
          <Badge size="xs" color="orange" variant="filled" px={4}>
            {warns}
          </Badge>
        ) : null,
    },
  ];

  const safeTab: RightTab = tabs.some((item) => item.value === tab) ? tab : 'workArea';

  return (
    <Tabs
      value={safeTab}
      onChange={(value) => value && setTab(value as RightTab)}
      keepMounted={false}
      style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
    >
      <Tabs.List grow>
        {tabs.map((item) => (
          <Tooltip key={item.value} label={item.label} withArrow position="bottom">
            <Tabs.Tab value={item.value} aria-label={item.label} px={0} pos="relative">
              {item.icon}
              {item.badge ? (
                <span style={{ position: 'absolute', top: 3, right: 8 }}>{item.badge}</span>
              ) : null}
            </Tabs.Tab>
          </Tooltip>
        ))}
      </Tabs.List>
      <ScrollArea className="panel-scroll" scrollbarSize={8} style={{ flex: 1 }}>
        <Tabs.Panel value="workArea" p="sm">
          <WorkAreaSection variant="panel" />
          <div style={{ marginTop: 'var(--mantine-spacing-md)' }}>
            <ReferenceSection variant="sub" />
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="tape" p="sm">
          <TapeSection variant="panel" />
          <div style={{ marginTop: 'var(--mantine-spacing-md)' }}>
            <TapeUsageSection variant="sub" />
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="model" p="sm">
          <BaseSection variant="panel" />
          <div style={{ marginTop: 'var(--mantine-spacing-md)' }}>
            <TapeRoutingSection variant="sub" />
          </div>
          <div style={{ marginTop: 'var(--mantine-spacing-md)' }}>
            <FrameSection variant="sub" />
          </div>
          <div style={{ marginTop: 'var(--mantine-spacing-md)' }}>
            <ProfileSection variant="sub" />
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="cut" p="sm">
          <CutSettingsSection variant="panel" />
        </Tabs.Panel>
        <Tabs.Panel value="seam" p="sm">
          <CutInspector variant="panel" />
        </Tabs.Panel>
        <Tabs.Panel value="ruler" p="sm">
          <RulerSection variant="panel" />
        </Tabs.Panel>
        <Tabs.Panel value="path" p="sm">
          <PathInspector variant="panel" />
        </Tabs.Panel>
        <Tabs.Panel value="checks" p="sm">
          <ChecksSection variant="panel" />
        </Tabs.Panel>
      </ScrollArea>
    </Tabs>
  );
}
