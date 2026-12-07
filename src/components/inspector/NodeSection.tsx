import { Badge, Button, Group, Paper, SegmentedControl, Stack, Text } from '@mantine/core';
import { IconScissors, IconTrash, IconVectorBezier2 } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { nodeKind } from '../../path/edit';
import type { NodeKind } from '../../types/project';

export function NodeSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const selection = useProjectStore((state) => state.selection);
  const setNodePosition = useProjectStore((state) => state.setNodePosition);
  const setNodeKind = useProjectStore((state) => state.setNodeKind);
  const setNodeFillet = useProjectStore((state) => state.setNodeFillet);
  const splitAtNode = useProjectStore((state) => state.splitAtNode);
  const deleteNodeAt = useProjectStore((state) => state.deleteNodeAt);
  const toggleClosed = useProjectStore((state) => state.toggleClosed);
  const reverse = useProjectStore((state) => state.reverse);

  const subpathIndex = selection
    ? doc.subpaths.findIndex((sp) => sp.id === selection.subpathId)
    : -1;
  const subpath = subpathIndex >= 0 ? doc.subpaths[subpathIndex] : null;
  const node = selection && subpath ? subpath.nodes[selection.nodeIndex] : null;

  return (
    <SectionCard variant={variant} title={t('sections.node')} icon={<IconVectorBezier2 size={13} />}>
      {!node || !subpath || !selection ? (
        <Text size="xs" c="dimmed">
          {t('node.noSelection')}
        </Text>
      ) : (
        <Stack gap="xs">
          <Group justify="space-between">
            <Badge size="xs" variant="light">
              {t('node.subpath')} {subpathIndex + 1}
            </Badge>
            <Text size="xs" c="dimmed" className="mono">
              {t('node.index')} {selection.nodeIndex + 1} / {subpath.nodes.length}
            </Text>
          </Group>
          <Group grow gap="xs">
            <NumberField
              label={t('node.x')}
              value={node.x}
              min={-100000}
              max={100000}
              step={0.5}
              precision={2}
              suffix=" mm"
              onChange={(value) =>
                setNodePosition(selection.subpathId, selection.nodeIndex, value, node.y, true)
              }
            />
            <NumberField
              label={t('node.y')}
              value={node.y}
              min={-100000}
              max={100000}
              step={0.5}
              precision={2}
              suffix=" mm"
              onChange={(value) =>
                setNodePosition(selection.subpathId, selection.nodeIndex, node.x, value, true)
              }
            />
          </Group>
          <SegmentedControl
            size="xs"
            fullWidth
            value={nodeKind(node)}
            onChange={(value) =>
              setNodeKind(selection.subpathId, selection.nodeIndex, value as NodeKind)
            }
            data={[
              { value: 'corner', label: t('node.corner') },
              { value: 'fillet', label: t('node.fillet') },
              { value: 'smooth', label: t('node.smooth') },
            ]}
          />
          {nodeKind(node) === 'fillet' ? (
            <NumberField
              label={t('node.filletRadius')}
              value={node.fillet ?? 0}
              min={0.1}
              max={500}
              step={0.5}
              precision={2}
              suffix=" mm"
              onChange={(value) =>
                setNodeFillet(selection.subpathId, selection.nodeIndex, value, true)
              }
            />
          ) : null}
          <Group grow gap={4}>
            <Button
              size="compact-xs"
              variant="light"
              color="red"
              leftSection={<IconTrash size={13} />}
              onClick={() => deleteNodeAt(selection.subpathId, selection.nodeIndex)}
            >
              {t('node.delete')}
            </Button>
            <Button
              size="compact-xs"
              variant="light"
              leftSection={<IconScissors size={13} />}
              disabled={
                !subpath.closed &&
                (selection.nodeIndex === 0 || selection.nodeIndex === subpath.nodes.length - 1)
              }
              onClick={() => splitAtNode(selection.subpathId, selection.nodeIndex)}
            >
              {t('node.split')}
            </Button>
            <Button size="compact-xs" variant="light" onClick={() => toggleClosed(subpath.id)}>
              {subpath.closed ? t('path.openPath') : t('path.closePath')}
            </Button>
            <Button size="compact-xs" variant="light" onClick={() => reverse(subpath.id)}>
              {t('path.reverse')}
            </Button>
          </Group>
          <Paper p={5} radius="sm" style={{ background: 'var(--mantine-color-default-hover)' }}>
            <Text size="xs" c="dimmed">
              {t('path.editHint')}
            </Text>
          </Paper>
        </Stack>
      )}
    </SectionCard>
  );
}
