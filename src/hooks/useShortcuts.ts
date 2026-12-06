import { useEffect } from 'react';
import { notifications } from '@mantine/notifications';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { saveProjectFile } from '../lib/projectFile';
import { finishDrawing } from '../lib/finishDrawing';
import i18n from '../i18n';

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.closest('input, textarea, select') ||
          target.isContentEditable)
      ) {
        return;
      }
      const project = useProjectStore.getState();
      const ui = useUIStore.getState();
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) project.redo();
        else project.undo();
        return;
      }
      if (mod && key === 'y') {
        event.preventDefault();
        project.redo();
        return;
      }
      if (mod && key === 's') {
        event.preventDefault();
        saveProjectFile(project.doc);
        notifications.show({ message: i18n.t('notifications.projectDownloaded'), color: 'teal' });
        return;
      }
      if (key === 'escape') {
        finishDrawing();
        project.clearSelection();
        return;
      }
      if (key === 'enter') {
        finishDrawing();
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        if (project.selection) {
          event.preventDefault();
          project.deleteNodeAt(project.selection.subpathId, project.selection.nodeIndex);
        }
        return;
      }
      if (key === 'v') ui.setTool('select');
      if (key === 'p') ui.setTool('pen');
      if (key === 'h') ui.setTool('pan');
      if (key === 'f') ui.setView(ui.view);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
