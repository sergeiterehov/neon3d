import { ScrollArea, Stack } from '@mantine/core';
import { ReferenceSection } from './sections/ReferenceSection';
import { WorkAreaSection } from './sections/WorkAreaSection';
import { TapeSection } from './sections/TapeSection';
import { BaseSection } from './sections/BaseSection';
import { FrameSection } from './sections/FrameSection';
import { CutSection } from './sections/CutSection';
import { PathSection } from './sections/PathSection';

export function LeftPanel() {
  return (
    <ScrollArea className="panel-scroll" scrollbarSize={8}>
      <Stack gap="sm" p="sm">
        <ReferenceSection />
        <WorkAreaSection />
        <TapeSection />
        <BaseSection />
        <FrameSection />
        <CutSection />
        <PathSection />
      </Stack>
    </ScrollArea>
  );
}
