import { ScrollArea, Stack } from '@mantine/core';
import { StripSection } from './inspector/StripSection';
import { HolesSection } from './inspector/HolesSection';
import { ModelSection } from './inspector/ModelSection';
import { NodeSection } from './inspector/NodeSection';
import { ChecksSection } from './inspector/ChecksSection';

export function RightPanel() {
  return (
    <ScrollArea className="panel-scroll" scrollbarSize={8}>
      <Stack gap="sm" p="sm">
        <StripSection />
        <NodeSection />
        <HolesSection />
        <ModelSection />
        <ChecksSection />
      </Stack>
    </ScrollArea>
  );
}
