import { Accordion, ScrollArea, Stack } from '@mantine/core';
import { IconCircleDot, IconRoute, IconScissors } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { PathSection } from './sections/PathSection';
import { CutSection } from './sections/CutSection';
import { StripSection } from './inspector/StripSection';
import { NodeSection } from './inspector/NodeSection';
import { HolesSection } from './inspector/HolesSection';

export function LeftPanel() {
  const { t } = useTranslation();
  return (
    <ScrollArea className="panel-scroll" scrollbarSize={8}>
      <Accordion
        multiple
        defaultValue={['paths', 'holes', 'cuts']}
        variant="separated"
        chevronPosition="left"
        mx="xs"
        my="xs"
      >
        <Accordion.Item value="paths">
          <Accordion.Control icon={<IconRoute size={16} />}>
            {t('sections.path')}
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="sm">
              <PathSection variant="plain" />
              <StripSection />
              <NodeSection />
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>
        <Accordion.Item value="holes">
          <Accordion.Control icon={<IconCircleDot size={16} />}>
            {t('sections.holes')}
          </Accordion.Control>
          <Accordion.Panel>
            <HolesSection variant="plain" />
          </Accordion.Panel>
        </Accordion.Item>
        <Accordion.Item value="cuts">
          <Accordion.Control icon={<IconScissors size={16} />}>
            {t('cut.title')}
          </Accordion.Control>
          <Accordion.Panel>
            <CutSection variant="plain" />
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </ScrollArea>
  );
}
