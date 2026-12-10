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
      const textField = target?.closest('textarea, select, input');
      const typing =
        !!target &&
        (target.isContentEditable ||
          (textField instanceof HTMLInputElement &&
            !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(textField.type)) ||
          (textField != null && textField.tagName !== 'INPUT'));
      if (typing) return;
      if (target?.closest('button, input') && (event.key === 'Enter' || event.key === ' ')) {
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
      if (mod && key === 'a') {
        event.preventDefault();
        project.selectPaths(project.doc.subpaths.map((subpath) => subpath.id));
        ui.setSelectedCut(null);
        ui.setSelectedRuler(null);
        ui.setRightTab('path');
        return;
      }
      if (mod && key === 'd') {
        event.preventDefault();
        project.duplicateSelection();
        return;
      }
      if (mod && key === 'g') {
        event.preventDefault();
        if (event.shiftKey) project.ungroupSelection();
        else project.groupSelection();
        return;
      }
      if (key === 'escape') {
        finishDrawing();
        ui.resetArc();
        if (ui.tool === 'pen' || ui.tool === 'arc' || ui.tool === 'ruler') {
          ui.setTool('select');
        }
        project.clearSelection();
        ui.setSelectedRuler(null);
        return;
      }
      if (key === 'enter') {
        finishDrawing();
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        if (project.selection) {
          project.deleteNodeAt(project.selection.subpathId, project.selection.nodeIndex);
        } else {
          project.deleteSelection();
        }
        return;
      }
      if (key.startsWith('arrow')) {
        event.preventDefault();
        const step = (project.doc.snapping.grid ? project.doc.workArea.gridStep : 1) * (event.shiftKey ? 10 : 1);
        const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
        const dy = key === 'arrowdown' ? -step : key === 'arrowup' ? step : 0;
        const selection = project.selection;
        if (selection) {
          const subpath = project.doc.subpaths.find((sp) => sp.id === selection.subpathId);
          const node = subpath?.nodes[selection.nodeIndex];
          if (subpath && node) {
            project.setNodePosition(subpath.id, selection.nodeIndex, node.x + dx, node.y + dy, true);
          }
        } else {
          project.moveSelectionBy(dx, dy);
        }
        return;
      }
      if (key === 'v') ui.setTool('select');
      if (key === 'p') ui.setTool('pen');
      if (key === 'a') ui.setTool('arc');
      if (key === 'c') ui.setTool('cut');
      if (key === 'j') project.joinSelectedPaths();
      if (key === '2') ui.setMode('2d');
      if (key === '3') ui.setMode('3d');
      if (key === 'f') ui.setView(ui.view);
    };
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('canvas')) return;
      // The preview supplies its own menu (CanvasContextMenu) instead of the native one.
      event.preventDefault();
      const ui = useUIStore.getState();
      if (ui.tool !== 'pen' && ui.tool !== 'arc') return;
      finishDrawing();
      ui.resetArc();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('contextmenu', onContextMenu);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, []);
}
