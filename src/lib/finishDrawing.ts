import { notifications } from '@mantine/notifications';
import i18n from '../i18n';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';

/**
 * Release the path being drawn (fit the last node, drop a stray single node) while
 * keeping the active drawing tool so the next line starts immediately.
 */
export function finishDrawing(): void {
  const project = useProjectStore.getState();
  const ui = useUIStore.getState();
  const doc = project.doc;
  const subpath = doc.subpaths.find((sp) => sp.id === project.activeSubpathId);
  if (ui.tool === 'pen' && subpath && !subpath.closed) {
    if (subpath.nodes.length < 2) {
      project.mutate((draft) => {
        draft.subpaths = draft.subpaths.filter((sp) => sp.id !== subpath.id);
      });
      project.setActiveSubpath(null);
    } else if (doc.snapping.magnet) {
      const fitted = project.applyMagnet(
        subpath.id,
        subpath.nodes.length - 1,
        doc.tape.cutPitch,
        doc.tape.snapTolerance,
      );
      if (fitted) {
        notifications.show({ message: i18n.t('strip.fitted'), color: 'teal' });
      }
    }
  }
  project.setActiveSubpath(null);
}
