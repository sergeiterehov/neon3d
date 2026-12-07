import { ScrollArea, Stack } from '@mantine/core';
import { StripSection } from './inspector/StripSection';
import { HolesSection } from './inspector/HolesSection';
import { ModelSection } from './inspector/ModelSection';
import { NodeSection } from './inspector/NodeSection';
import { ChecksSection } from './inspector/ChecksSection';
import { CutInspector } from './inspector/CutInspector';
import { useUIStore } from '../store/uiStore';

export function RightPanel() {
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  return (
    <ScrollArea className="panel-scroll" scrollbarSize={8}>
      <Stack gap="sm" p="sm">
        {selectedCutId ? (
          <CutInspector />
        ) : (
          <>
            <StripSection />
            <NodeSection />
          </>
        )}
        <HolesSection />
        <ModelSection />
        <ChecksSection />
      </Stack>
    </ScrollArea>
  );
}
