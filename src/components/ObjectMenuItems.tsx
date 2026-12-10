import { Menu } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconArrowBackUp,
  IconCut,
  IconRuler2,
  IconCopy,
  IconFolderPlus,
  IconHammer,
  IconLink,
  IconMaximize,
  IconPolygon,
  IconScissors,
  IconTrash,
  IconUnlink,
  IconVectorSpline,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { descendantGroupIds } from '../path/groups';
import { autoCutLines, boundsOfFaces, trimCutToNetwork, workAreaRing } from '../geometry/cuts';
import { computeTapeRuns } from '../geometry/runs';

export const ROOT_PATHS = 'root:paths';
export const ROOT_HOLES = 'root:holes';
export const ROOT_CUTS = 'root:cuts';
export const ROOT_PARTS = 'root:parts';
export const ROOT_RULERS = 'root:rulers';

/** Context menu entries shared by the object tree and the 3D preview. */
export function ObjectMenuItems({ value }: { value: string }) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const plan = usePlanStore((state) => state.plan);
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const setCuts = useProjectStore((state) => state.setCuts);
  const setCutEnabled = useProjectStore((state) => state.setCutEnabled);
  const selectPath = useProjectStore((state) => state.selectPath);
  const clearSelection = useProjectStore((state) => state.clearSelection);
  const deleteSelection = useProjectStore((state) => state.deleteSelection);
  const duplicateSelection = useProjectStore((state) => state.duplicateSelection);
  const cloneSelection = useProjectStore((state) => state.cloneSelection);
  const groupSelection = useProjectStore((state) => state.groupSelection);
  const ungroupSelection = useProjectStore((state) => state.ungroupSelection);
  const joinSelectedPaths = useProjectStore((state) => state.joinSelectedPaths);
  const detachArcs = useProjectStore((state) => state.detachArcs);
  const reverse = useProjectStore((state) => state.reverse);
  const toggleClosed = useProjectStore((state) => state.toggleClosed);
  const setPathKind = useProjectStore((state) => state.setPathKind);
  const fitSelection = useProjectStore((state) => state.fitSelectionToWorkArea);
  const fitAll = useProjectStore((state) => state.fitPathsToWorkArea);
  const deleteCut = useProjectStore((state) => state.deleteCut);
  const deleteRuler = useProjectStore((state) => state.deleteRuler);
  const splitPathRuns = useProjectStore((state) => state.splitPathRuns);
  const duplicateSourceOf = useProjectStore((state) => state.duplicateSourceOf);
  const detachClone = useProjectStore((state) => state.detachClone);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const setTool = useUIStore((state) => state.setTool);
  const setRightTab = useUIStore((state) => state.setRightTab);
  const setSelectedRuler = useUIStore((state) => state.setSelectedRuler);
  const openCalibrate = useUIStore((state) => state.openCalibrate);

  const autoCut = () => {
    const baseFaces = plan?.baseFaces ?? [];
    const ring = workAreaRing(doc.workArea);
    const bounds = boundsOfFaces(baseFaces, 10);
    if (!bounds) {
      notifications.show({ message: t('cut.noRoom'), color: 'orange' });
      return;
    }
    const lines = autoCutLines(bounds, doc.cut.printer);
    const trimmed = lines.map((line, index) =>
      trimCutToNetwork(
        ring,
        lines.filter((_, other) => other !== index),
        line.a,
        line.b,
      ),
    );
    setCuts(trimmed);
    setSelectedCut(null);
    if (!doc.cut.enabled) setCutEnabled(true);
    notifications.show({ message: t('cut.autoDone', { count: lines.length }), color: 'teal' });
  };

  if (value === ROOT_PATHS) {
    return (
      <>
        <Menu.Item leftSection={<IconMaximize size={14} />} onClick={() => fitAll()}>
          {t('path.fitAll')}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          leftSection={<IconFolderPlus size={14} />}
          disabled={selectedPathIds.length === 0 && selectedGroupIds.length === 0}
          onClick={() => groupSelection()}
        >
          {t('path.group')}
        </Menu.Item>
      </>
    );
  }
  if (value === ROOT_HOLES) return <Menu.Item disabled>{t('holes.empty')}</Menu.Item>;
  if (value === ROOT_RULERS) {
    return (
      <>
        <Menu.Item leftSection={<IconRuler2 size={14} />} onClick={() => setTool('ruler')}>
          {t('ruler.add')}
        </Menu.Item>
        {doc.rulers.length === 0 ? (
          <>
            <Menu.Divider />
            <Menu.Item disabled>{t('ruler.empty')}</Menu.Item>
          </>
        ) : null}
      </>
    );
  }
  if (value.startsWith('ruler:')) {
    const id = value.slice(6);
    return (
      <>
        <Menu.Item leftSection={<IconRuler2 size={14} />} onClick={() => openCalibrate(id)}>
          {t('ruler.calibrate')}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          color="red"
          leftSection={<IconTrash size={14} />}
          onClick={() => {
            deleteRuler(id);
            setSelectedRuler(null);
          }}
        >
          {t('common.delete')}
        </Menu.Item>
      </>
    );
  }
  if (value === ROOT_CUTS) {
    return (
      <>
        <Menu.Item leftSection={<IconScissors size={14} />} onClick={autoCut}>
          {t('cut.auto')}
        </Menu.Item>
        <Menu.Item leftSection={<IconScissors size={14} />} onClick={() => setTool('cut')}>
          {t('cut.add')}
        </Menu.Item>
        <Menu.Item
          leftSection={<IconScissors size={14} />}
          disabled={!doc.cut.enabled}
          onClick={() => setCutEnabled(false)}
        >
          {t('cut.disable')}
        </Menu.Item>
      </>
    );
  }
  if (value.startsWith('cut:')) {
    const id = value.slice(4);
    return (
      <>
        <Menu.Item
          onClick={() => {
            clearSelection();
            setSelectedCut(id);
            setRightTab('seam');
          }}
        >
          {t('cut.settings')}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          color="red"
          leftSection={<IconTrash size={14} />}
          onClick={() => {
            deleteCut(id);
            if (selectedCutId === id) setSelectedCut(null);
          }}
        >
          {t('common.delete')}
        </Menu.Item>
      </>
    );
  }
  if (value.startsWith('group:')) {
    return (
      <>
        <Menu.Item leftSection={<IconFolderPlus size={14} />} onClick={() => groupSelection()}>
          {t('path.group')}
        </Menu.Item>
        <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => duplicateSelection()}>
          {t('path.duplicate')}
        </Menu.Item>
        <Menu.Item leftSection={<IconUnlink size={14} />} onClick={() => ungroupSelection()}>
          {t('path.ungroup')}
        </Menu.Item>
        <Menu.Item leftSection={<IconMaximize size={14} />} onClick={() => fitSelection()}>
          {t('path.fitSelection')}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          color="red"
          leftSection={<IconTrash size={14} />}
          onClick={() => deleteSelection()}
        >
          {t('common.delete')}
        </Menu.Item>
      </>
    );
  }
  if (value.startsWith('path:')) {
    const id = value.slice(5);
    const subpath = doc.subpaths.find((item) => item.id === id);
    if (!subpath) return null;
    const inSelection =
      selectedPathIds.includes(id) ||
      (!!subpath.groupId &&
        selectedGroupIds.some((groupId) =>
          descendantGroupIds(doc.groups, groupId).has(subpath.groupId as string),
        ));
    const multi = selectedPathIds.length + selectedGroupIds.length > 1;
    // Splitting makes sense only when the path lays more than one tape segment.
    const runCount = computeTapeRuns(doc).runs.filter((run) => run.pathIds.includes(id)).length;
    if (multi && inSelection) {
      return (
        <>
          <Menu.Item
            leftSection={<IconVectorSpline size={14} />}
            onClick={() => {
              if (!joinSelectedPaths()) {
                notifications.show({ message: t('strip.cannotFit'), color: 'orange' });
              }
            }}
          >
            {t('path.join')}
          </Menu.Item>
          <Menu.Item
            leftSection={<IconFolderPlus size={14} />}
            disabled={selectedGroupIds.length > 0}
            onClick={() => groupSelection()}
          >
            {t('path.group')}
          </Menu.Item>
          <Menu.Item leftSection={<IconUnlink size={14} />} onClick={() => ungroupSelection()}>
            {t('path.ungroup')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => duplicateSelection()}>
            {t('path.duplicate')}
          </Menu.Item>
          <Menu.Item leftSection={<IconMaximize size={14} />} onClick={() => fitSelection()}>
            {t('path.fitSelection')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item
            color="red"
            leftSection={<IconTrash size={14} />}
            onClick={() => deleteSelection()}
          >
            {t('common.delete')}
          </Menu.Item>
        </>
      );
    }
    if (subpath.cloneOf) {
      // Splitting this clone makes it standalone first, so the source keeps its tape.
      return (
        <>
          <Menu.Item disabled>{t('path.cloneReadOnly')}</Menu.Item>
          <Menu.Divider />
          <Menu.Item
            leftSection={<IconUnlink size={14} />}
            onClick={() => {
              if (detachClone(id)) {
                notifications.show({ message: t('path.detachDone'), color: 'teal' });
              }
            }}
          >
            {t('path.detach')}
          </Menu.Item>
          <Menu.Item
            leftSection={<IconCut size={14} />}
            disabled={runCount < 2}
            onClick={() => {
              if (splitPathRuns(id)) {
                notifications.show({
                  message: t('path.splitRunsDone', { count: runCount }),
                  color: 'teal',
                });
              }
            }}
          >
            {t('path.splitRuns')}
          </Menu.Item>
          <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => duplicateSourceOf(id)}>
            {t('path.duplicate')}
          </Menu.Item>
          <Menu.Item
            leftSection={<IconLink size={14} />}
            onClick={() => {
              selectPath(id);
              cloneSelection();
            }}
          >
            {t('path.clone')}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item
            color="red"
            leftSection={<IconTrash size={14} />}
            onClick={() => {
              selectPath(id);
              deleteSelection();
            }}
          >
            {t('common.delete')}
          </Menu.Item>
        </>
      );
    }
    return (
      <>
        <Menu.Item
          leftSection={<IconHammer size={14} />}
          onClick={() => setPathKind(id, subpath.kind === 'construction' ? 'strip' : 'construction')}
        >
          {subpath.kind === 'construction' ? t('path.makeStrip') : t('path.makeConstruction')}
        </Menu.Item>
        <Menu.Item leftSection={<IconArrowBackUp size={14} />} onClick={() => reverse(id)}>
          {t('path.reverse')}
        </Menu.Item>
        {subpath.arcs?.length ? (
          <Menu.Item leftSection={<IconVectorSpline size={14} />} onClick={() => detachArcs(id)}>
            {t('path.toSpline')}
          </Menu.Item>
        ) : null}
        <Menu.Item leftSection={<IconPolygon size={14} />} onClick={() => toggleClosed(id)}>
          {subpath.closed ? t('path.openPath') : t('path.closePath')}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          leftSection={<IconCut size={14} />}
          disabled={runCount < 2}
          onClick={() => {
            selectPath(id);
            if (splitPathRuns(id)) {
              notifications.show({
                message: t('path.splitRunsDone', { count: runCount }),
                color: 'teal',
              });
            }
          }}
        >
          {t('path.splitRuns')}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => duplicateSelection()}>
          {t('path.duplicate')}
        </Menu.Item>
        <Menu.Item leftSection={<IconLink size={14} />} onClick={() => cloneSelection()}>
          {t('path.clone')}
        </Menu.Item>
        <Menu.Item leftSection={<IconMaximize size={14} />} onClick={() => fitSelection()}>
          {t('path.fitSelection')}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          color="red"
          leftSection={<IconTrash size={14} />}
          onClick={() => {
            selectPath(id);
            deleteSelection();
          }}
        >
          {t('common.delete')}
        </Menu.Item>
      </>
    );
  }
  return null;
}
