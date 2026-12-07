import { AppShell } from '@mantine/core';
import { TopBar } from './components/TopBar';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { StatusBar } from './components/StatusBar';
import { Viewport } from './viewport/Viewport';
import { CanvasContextMenu } from './components/CanvasContextMenu';
import { PathImportDialog } from './components/PathImportDialog';
import { ExportDialog } from './components/ExportDialog';
import { CalibrateDialog } from './components/CalibrateDialog';
import { HelpDialog } from './components/HelpDialog';
import { useModelBuild } from './geometry/useModelBuild';
import { useShortcuts } from './hooks/useShortcuts';
import { useUIStore } from './store/uiStore';

export default function App() {
  useModelBuild();
  useShortcuts();
  const modal = useUIStore((state) => state.modal);

  return (
    <>
      <AppShell
        header={{ height: 48 }}
        footer={{ height: 28 }}
        navbar={{ width: 304, breakpoint: 'sm' }}
        aside={{ width: 344, breakpoint: 'sm' }}
        padding={0}
        mode="static"
      >
        <AppShell.Header>
          <TopBar />
        </AppShell.Header>
        <AppShell.Navbar>
          <LeftPanel />
        </AppShell.Navbar>
        <AppShell.Main>
          <Viewport />
        </AppShell.Main>
        <AppShell.Aside>
          <RightPanel />
        </AppShell.Aside>
        <AppShell.Footer>
          <StatusBar />
        </AppShell.Footer>
      </AppShell>
      <CanvasContextMenu />
      {modal === 'import' ? <PathImportDialog /> : null}
      {modal === 'export' ? <ExportDialog /> : null}
      {modal === 'help' ? <HelpDialog /> : null}
      {modal === 'calibrate' ? <CalibrateDialog /> : null}
    </>
  );
}
