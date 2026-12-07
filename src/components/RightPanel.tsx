import { useState, type ReactNode } from 'react';
import { ScrollArea, Tabs, Tooltip } from '@mantine/core';
import {
  IconBox,
  IconCircleCheck,
  IconFrame,
  IconLayoutBoard,
  IconPhoto,
  IconPrinter,
  IconRuler2,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { ReferenceSection } from './sections/ReferenceSection';
import { WorkAreaSection } from './sections/WorkAreaSection';
import { TapeSection } from './sections/TapeSection';
import { BaseSection } from './sections/BaseSection';
import { FrameSection } from './sections/FrameSection';
import { CutSettingsSection } from './sections/CutSettingsSection';
import { ModelSection } from './inspector/ModelSection';
import { ChecksSection } from './inspector/ChecksSection';

interface RightTab {
  value: string;
  icon: ReactNode;
  label: string;
  content: ReactNode;
}

export function RightPanel() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('reference');

  const tabs: RightTab[] = [
    {
      value: 'reference',
      icon: <IconPhoto size={17} />,
      label: t('sections.reference'),
      content: <ReferenceSection variant="panel" />,
    },
    {
      value: 'workArea',
      icon: <IconRuler2 size={17} />,
      label: t('sections.workArea'),
      content: <WorkAreaSection variant="panel" />,
    },
    {
      value: 'tape',
      icon: <IconLayoutBoard size={17} />,
      label: t('sections.tape'),
      content: <TapeSection variant="panel" />,
    },
    {
      value: 'base',
      icon: <IconBox size={17} />,
      label: t('sections.base'),
      content: <BaseSection variant="panel" />,
    },
    {
      value: 'frame',
      icon: <IconFrame size={17} />,
      label: t('sections.frame'),
      content: <FrameSection variant="panel" />,
    },
    {
      value: 'cut',
      icon: <IconPrinter size={17} />,
      label: t('cut.title'),
      content: <CutSettingsSection variant="panel" />,
    },
    {
      value: 'model',
      icon: <IconBox size={17} />,
      label: t('sections.model'),
      content: <ModelSection variant="panel" />,
    },
    {
      value: 'checks',
      icon: <IconCircleCheck size={17} />,
      label: t('sections.checks'),
      content: <ChecksSection variant="panel" />,
    },
  ];

  return (
    <Tabs
      value={tab}
      onChange={(value) => setTab(value ?? 'reference')}
      keepMounted={false}
      style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
    >
      <Tabs.List grow>
        {tabs.map((item) => (
          <Tooltip key={item.value} label={item.label} withArrow position="bottom">
            <Tabs.Tab value={item.value} aria-label={item.label} px={0}>
              {item.icon}
            </Tabs.Tab>
          </Tooltip>
        ))}
      </Tabs.List>
      <ScrollArea className="panel-scroll" scrollbarSize={8} style={{ flex: 1 }}>
        {tabs.map((item) => (
          <Tabs.Panel key={item.value} value={item.value} p="sm">
            {item.content}
          </Tabs.Panel>
        ))}
      </ScrollArea>
    </Tabs>
  );
}
