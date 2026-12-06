import { useState } from 'react';
import {
  Alert,
  Button,
  Divider,
  Group,
  Modal,
  SegmentedControl,
  Stack,
  Text,
} from '@mantine/core';
import { IconAlertCircle, IconDownload, IconFileCode, IconPackage } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { useModelStore } from '../store/modelStore';
import { geometryClient } from '../geometry/client';
import { ensureModelBuilt } from '../geometry/useModelBuild';
import { downloadBlob, sanitizeFilename } from '../lib/download';
import { saveProjectFile } from '../lib/projectFile';

type Format = 'step' | 'stl' | 'project';
type Part = 'assembly' | 'base' | 'frame';

const QUALITY: Record<'draft' | 'normal' | 'fine', { tolerance: number; angular: number }> = {
  draft: { tolerance: 0.16, angular: 0.35 },
  normal: { tolerance: 0.08, angular: 0.2 },
  fine: { tolerance: 0.035, angular: 0.12 },
};

export function ExportDialog() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const closeModal = useUIStore((state) => state.closeModal);
  const building = useModelStore((state) => state.building);
  const error = useModelStore((state) => state.error);
  const [format, setFormat] = useState<Format>('step');
  const [part, setPart] = useState<Part>('assembly');
  const [quality, setQuality] = useState<'draft' | 'normal' | 'fine'>('normal');
  const [busy, setBusy] = useState(false);

  const baseName = sanitizeFilename(doc.name);

  const download = async () => {
    if (format === 'project') {
      saveProjectFile(doc);
      notifications.show({ message: t('notifications.projectDownloaded'), color: 'teal' });
      return;
    }
    setBusy(true);
    try {
      await ensureModelBuilt(doc);
      const tolerance = QUALITY[quality].tolerance;
      const buffer = await geometryClient.exportPart(part, format, tolerance);
      const extension = format === 'step' ? 'step' : 'stl';
      const name =
        part === 'assembly'
          ? `${baseName}-assembly.${extension}`
          : `${baseName}-${part}.${extension}`;
      const blob = new Blob([buffer], {
        type: format === 'step' ? 'application/step' : 'model/stl',
      });
      downloadBlob(blob, name);
      notifications.show({ message: t('notifications.exportDownloaded', { name }), color: 'teal' });
    } catch (exportError) {
      notifications.show({
        message:
          exportError instanceof Error
            ? `${t('notifications.exportFailed')}: ${exportError.message}`
            : t('notifications.exportFailed'),
        color: 'red',
      });
    } finally {
      setBusy(false);
    }
  };

  const frameExists = doc.frame.enabled;

  return (
    <Modal
      opened
      onClose={closeModal}
      title={t('export.title')}
      size="md"
      centered
      overlayProps={{ blur: 3 }}
    >
      <Stack gap="sm">
        <div>
          <Text size="xs" mb={4}>
            {t('common.export')}
          </Text>
          <SegmentedControl
            size="xs"
            fullWidth
            value={format}
            onChange={(value) => {
              const next = value as Format;
              setFormat(next);
              if (next === 'stl' && part === 'assembly') setPart('base');
            }}
            data={[
              { value: 'step', label: t('export.step') },
              { value: 'stl', label: t('export.stl') },
              { value: 'project', label: t('export.project') },
            ]}
          />
        </div>

        {format !== 'project' ? (
          <div>
            <Text size="xs" mb={4}>
              {t('model.part')}
            </Text>
            <SegmentedControl
              size="xs"
              fullWidth
              value={part}
              onChange={(value) => setPart(value as Part)}
              data={
                format === 'step'
                  ? [
                      { value: 'assembly', label: t('export.assembly') },
                      { value: 'base', label: t('export.basePart') },
                      { value: 'frame', label: t('export.framePart') },
                    ]
                  : [
                      { value: 'base', label: t('export.basePart') },
                      { value: 'frame', label: t('export.framePart') },
                    ]
              }
            />
            {format === 'step' && part === 'assembly' && !frameExists ? (
              <Text size="xs" c="dimmed" mt={4}>
                {t('checks.frameOff')}
              </Text>
            ) : null}
          </div>
        ) : null}

        {format === 'stl' ? (
          <div>
            <Text size="xs" mb={4}>
              {t('export.quality')}
            </Text>
            <SegmentedControl
              size="xs"
              fullWidth
              value={quality}
              onChange={(value) => setQuality(value as 'draft' | 'normal' | 'fine')}
              data={[
                { value: 'draft', label: t('common.draft') },
                { value: 'normal', label: t('common.normal') },
                { value: 'fine', label: t('common.fine') },
              ]}
            />
            <Text size="xs" c="dimmed" mt={6} lh={1.35}>
              {t('export.stlHint')}
            </Text>
          </div>
        ) : null}

        {format === 'project' ? (
          <Alert variant="light" color="teal" icon={<IconFileCode size={16} />}>
            <Text size="xs">{t('export.projectHint')}</Text>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="light" color="red" icon={<IconAlertCircle size={16} />}>
            <Text size="xs">{error}</Text>
          </Alert>
        ) : null}

        <Divider />
        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            {format === 'stl'
              ? t('export.stlHint')
              : format === 'step'
                ? t('export.assembly')
                : t('export.project')}
          </Text>
          <Group gap="xs">
            <Button variant="default" size="sm" onClick={closeModal}>
              {t('common.close')}
            </Button>
            <Button
              size="sm"
              leftSection={format === 'project' ? <IconPackage size={15} /> : <IconDownload size={15} />}
              loading={busy}
              disabled={building || (format !== 'project' && !!error)}
              onClick={() => void download()}
            >
              {busy ? t('export.preparing') : t('export.download')}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
