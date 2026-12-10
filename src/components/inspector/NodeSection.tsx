import { ActionIcon, Group, SegmentedControl, Stack, Tooltip } from '@mantine/core';
import { IconScissors, IconTrash, IconVectorSpline } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { FieldLabel } from '../Hint';
import { useProjectStore } from '../../store/projectStore';
import { nodeCurve, nodeKind } from '../../path/edit';
import type { NodeKind } from '../../types/project';

/** The selected node: position, kind and the handles of a smooth node. */
export function NodeSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const selection = useProjectStore((state) => state.selection);
  const setNodePosition = useProjectStore((state) => state.setNodePosition);
  const setNodeKind = useProjectStore((state) => state.setNodeKind);
  const setNodeFillet = useProjectStore((state) => state.setNodeFillet);
  const setNodeCurve = useProjectStore((state) => state.setNodeCurve);
  const fitNodeTangent = useProjectStore((state) => state.fitNodeTangent);
  const splitAtNode = useProjectStore((state) => state.splitAtNode);
  const deleteNodeAt = useProjectStore((state) => state.deleteNodeAt);

  const subpath = selection
    ? doc.subpaths.find((sp) => sp.id === selection.subpathId) ?? null
    : null;
  const node = selection && subpath ? subpath.nodes[selection.nodeIndex] : null;
  if (!node || !subpath || !selection) return null;

  const kind = nodeKind(node);
  const curve = nodeCurve(node);
  const canSplit =
    subpath.closed ||
    (selection.nodeIndex > 0 && selection.nodeIndex < subpath.nodes.length - 1);

  return (
    <SectionCard
      variant={variant}
      title={t('sections.node')}
      actions={
        <Group gap={2} wrap="nowrap">
          <Tooltip label={t('node.delete')} withArrow>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="red"
              aria-label={t('node.delete')}
              onClick={() => deleteNodeAt(selection.subpathId, selection.nodeIndex)}
            >
              <IconTrash size={14} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t('node.split')} withArrow>
            <ActionIcon
              size="sm"
              variant="subtle"
              aria-label={t('node.split')}
              disabled={!canSplit}
              onClick={() => splitAtNode(selection.subpathId, selection.nodeIndex)}
            >
              <IconScissors size={14} />
            </ActionIcon>
          </Tooltip>
        </Group>
      }
    >
      <Stack gap="xs">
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
        <div>
          <FieldLabel mb={4}>{t('node.connection')}</FieldLabel>
          <SegmentedControl
            size="xs"
            fullWidth
            value={kind}
            onChange={(value) =>
              setNodeKind(selection.subpathId, selection.nodeIndex, value as NodeKind)
            }
            data={[
              { value: 'corner', label: t('node.corner') },
              { value: 'smooth', label: t('node.smooth') },
              { value: 'fillet', label: t('node.fillet') },
            ]}
          />
        </div>
        {kind === 'fillet' ? (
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
        {kind === 'smooth' ? (
          <Group gap="xs" wrap="nowrap" align="flex-end">
            <div style={{ flex: 1 }}>
              <NumberField
                label={t('node.curveAngle')}
                value={Math.round(curve.angle * 10) / 10}
                min={-180}
                max={180}
                step={1}
                precision={1}
                suffix="°"
                onChange={(value) =>
                  setNodeCurve(
                    selection.subpathId,
                    selection.nodeIndex,
                    value,
                    curve.tension || 1,
                  )
                }
              />
            </div>
            <div style={{ flex: 1 }}>
              <NumberField
                label={t('node.curveTension')}
                value={curve.tension}
                min={0}
                max={5000}
                step={0.5}
                precision={2}
                suffix=" mm"
                onChange={(value) =>
                  setNodeCurve(selection.subpathId, selection.nodeIndex, curve.angle, value)
                }
              />
            </div>
            <Tooltip label={t('node.curveTangentHint')} withArrow maw={240} multiline>
              <ActionIcon
                size="input-xs"
                variant="subtle"
                aria-label={t('node.curveTangent')}
                onClick={() => fitNodeTangent(selection.subpathId, selection.nodeIndex)}
              >
                <IconVectorSpline size={15} />
              </ActionIcon>
            </Tooltip>
          </Group>
        ) : null}
      </Stack>
    </SectionCard>
  );
}
