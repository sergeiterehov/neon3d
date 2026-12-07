import { useMemo } from 'react';
import {
  ActionIcon,
  Badge,
  Button,
  Divider,
  Group,
  Paper,
  Stack,
  Switch,
  Text,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconScissors, IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard } from '../SectionCard';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';
import { useModelStore } from '../../store/modelStore';
import { createBuildRequest, geometryRequestKey } from '../../geometry/request';
import {
  autoCutLines,
  boundsOfFaces,
  buildCutFaces,
  trimCutToNetwork,
} from '../../geometry/cuts';

export function CutSection() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const setCutEnabled = useProjectStore((state) => state.setCutEnabled);
  const setCutPrinter = useProjectStore((state) => state.setCutPrinter);
  const setCuts = useProjectStore((state) => state.setCuts);
  const deleteCut = useProjectStore((state) => state.deleteCut);
  const clearSelection = useProjectStore((state) => state.clearSelection);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const setTool = useUIStore((state) => state.setTool);
  const building = useModelStore((state) => state.building);
  const pieces = useModelStore((state) => state.pieces);
  const buildKey = useModelStore((state) => state.buildKey);

  const request = useMemo(() => createBuildRequest(doc), [doc]);
  const plan = request.cutPlan ?? null;
  const stale = doc.cut.enabled && buildKey !== geometryRequestKey(request);
  const cuts = doc.cut.cuts;

  const selectCut = (id: string) => {
    clearSelection();
    setSelectedCut(id);
  };

  const autoSplit = () => {
    const request = createBuildRequest(doc);
    const { baseFaces } = buildCutFaces(request, doc.frame);
    const bounds = boundsOfFaces(baseFaces, 10);
    if (!bounds) {
      notifications.show({ message: t('cut.noRoom'), color: 'orange' });
      return;
    }
    const lines = autoCutLines(bounds, doc.cut.printer);
    const trimmed = lines.map((line, index) =>
      trimCutToNetwork(
        baseFaces,
        lines.filter((_, otherIndex) => otherIndex !== index),
        line.a,
        line.b,
      ),
    );
    setCuts(trimmed);
    setSelectedCut(null);
    if (!doc.cut.enabled) setCutEnabled(true);
    notifications.show({
      message: t('cut.autoDone', { count: lines.length }),
      color: 'teal',
    });
  };

  const fitPieces = pieces ?? [];

  return (
    <SectionCard
      title={t('cut.title')}
      icon={<IconScissors size={13} />}
      description={t('cut.hint')}
      actions={
        <Switch
          size="xs"
          checked={doc.cut.enabled}
          aria-label={t('cut.enabled')}
          onChange={(event) => setCutEnabled(event.currentTarget.checked)}
        />
      }
    >
      <Stack gap="xs">
        <Group grow gap="xs">
          <NumberField
            label={t('cut.bedX')}
            value={doc.cut.printer.bedX}
            min={60}
            max={2000}
            step={5}
            precision={0}
            suffix=" mm"
            onChange={(value) => setCutPrinter({ bedX: value })}
          />
          <NumberField
            label={t('cut.bedY')}
            value={doc.cut.printer.bedY}
            min={60}
            max={2000}
            step={5}
            precision={0}
            suffix=" mm"
            onChange={(value) => setCutPrinter({ bedY: value })}
          />
        </Group>
        <Group grow gap="xs">
          <NumberField
            label={t('cut.bedZ')}
            value={doc.cut.printer.bedZ}
            min={60}
            max={2000}
            step={5}
            precision={0}
            suffix=" mm"
            onChange={(value) => setCutPrinter({ bedZ: value })}
          />
          <NumberField
            label={t('cut.margin')}
            value={doc.cut.printer.margin}
            min={0}
            max={50}
            step={1}
            precision={0}
            suffix=" mm"
            onChange={(value) => setCutPrinter({ margin: value })}
          />
        </Group>

        <Group grow gap="xs">
          <Button
            size="compact-xs"
            variant="light"
            leftSection={<IconScissors size={13} />}
            onClick={autoSplit}
          >
            {t('cut.auto')}
          </Button>
          <Button
            size="compact-xs"
            variant="light"
            leftSection={<IconScissors size={13} />}
            onClick={() => {
              if (!doc.cut.enabled) setCutEnabled(true);
              setTool('cut');
            }}
          >
            {t('cut.add')}
          </Button>
        </Group>

        <Divider />

        {cuts.length === 0 ? (
          <Text size="xs" c="dimmed">
            {t('cut.noCuts')}
          </Text>
        ) : (
          <Stack gap={4}>
            {cuts.map((cut, index) => {
              const placement = plan?.joints.find((joint) => joint.cutId === cut.id);
              const selected = cut.id === selectedCutId;
              const angle = Math.round(
                (Math.atan2(cut.b.y - cut.a.y, cut.b.x - cut.a.x) * 180) / Math.PI,
              );
              return (
                <Paper
                  key={cut.id}
                  withBorder
                  p={6}
                  radius="sm"
                  onClick={() => selectCut(cut.id)}
                  style={{
                    cursor: 'pointer',
                    borderColor: selected ? 'var(--mantine-color-teal-6)' : undefined,
                    background: selected
                      ? 'light-dark(var(--mantine-color-teal-0), rgba(32,201,151,0.10))'
                      : undefined,
                  }}
                >
                  <Group justify="space-between" wrap="nowrap" gap={4}>
                    <Group gap={6} wrap="nowrap">
                      <Badge size="xs" variant="light" color={selected ? 'teal' : 'gray'} circle>
                        {index + 1}
                      </Badge>
                      <Text size="xs" fw={500}>
                        {cut.joint.kind === 'plate-screw'
                          ? t('cut.plateScrew')
                          : cut.joint.kind === 'frame-bridge'
                            ? t('cut.frameBridge')
                            : t('cut.plateGlue')}
                      </Text>
                      <Text size="xs" c="dimmed" className="mono">
                        {angle}°
                      </Text>
                      {!placement && doc.cut.enabled && cut.joint.kind !== 'frame-bridge' ? (
                        <Tooltip label={t('cut.noRoom')} withArrow>
                          <Badge size="xs" variant="light" color="orange">
                            !
                          </Badge>
                        </Tooltip>
                      ) : null}
                    </Group>
                    <Tooltip label={t('cut.delete')} withArrow>
                      <ActionIcon
                        size="xs"
                        variant="subtle"
                        color="red"
                        onClick={(event) => {
                          event.stopPropagation();
                          deleteCut(cut.id);
                          if (selectedCutId === cut.id) setSelectedCut(null);
                        }}
                      >
                        <IconTrash size={13} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </Paper>
              );
            })}
          </Stack>
        )}

        {doc.cut.enabled ? (
          <>
            <Divider />
            <Group justify="space-between">
              <Text size="xs" fw={600}>
                {t('cut.pieces')}
              </Text>
              <Text size="xs" c="dimmed">
                {building ? t('cut.building') : `${fitPieces.length}`}
              </Text>
            </Group>
            {!building && stale ? (
              <Text size="xs" c="orange.4">
                {t('cut.stale')}
              </Text>
            ) : null}
            {!building && fitPieces.length === 0 ? (
              <Text size="xs" c="dimmed">
                {t('cut.noPieces')}
              </Text>
            ) : null}
            {fitPieces.slice(0, 8).map((piece) => {
              const bbox = piece.bbox;
              if (!bbox) return null;
              const sx = bbox.max[0] - bbox.min[0];
              const sy = bbox.max[1] - bbox.min[1];
              const usableX = doc.cut.printer.bedX - doc.cut.printer.margin * 2;
              const usableY = doc.cut.printer.bedY - doc.cut.printer.margin * 2;
              const fits = sx <= usableX && sy <= usableY;
              return (
                <Group key={`fit-${piece.id}`} justify="space-between" wrap="nowrap">
                  <Text size="xs">
                    {piece.label} · {sx.toFixed(1)} × {sy.toFixed(1)} mm
                  </Text>
                  <Badge size="xs" variant="light" color={fits ? 'teal' : 'red'}>
                    {fits ? t('cut.fit') : t('cut.over')}
                  </Badge>
                </Group>
              );
            })}
          </>
        ) : null}
      </Stack>
    </SectionCard>
  );
}
