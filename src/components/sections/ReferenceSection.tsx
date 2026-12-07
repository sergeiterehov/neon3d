import { useRef, useState } from 'react';
import {
  ActionIcon,
  Box,
  Button,
  Checkbox,
  FileButton,
  Group,
  Image,
  Progress,
  Stack,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPhoto, IconTrash, IconUpload } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { DeferredSlider } from '../DeferredSlider';
import { NumberField } from '../NumberField';
import { useProjectStore } from '../../store/projectStore';
import { fittedImageSize, processReferenceImage } from '../../lib/image';

export function ReferenceSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const ref = doc.reference;

  const loadFile = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const image = await processReferenceImage(file);
      commit((draft) => {
        draft.reference = {
          ...draft.reference,
          dataUrl: image.dataUrl,
          fileName: file.name,
          naturalWidth: image.width,
          naturalHeight: image.height,
          visible: true,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        };
      });
    } catch (error) {
      notifications.show({
        message: error instanceof Error ? error.message : t('reference.tooLarge'),
        color: 'red',
      });
    }
  };

  const fitted = fittedImageSize(
    ref.naturalWidth,
    ref.naturalHeight,
    doc.workArea.width,
    doc.workArea.height,
    ref.scale,
  );

  const fitAreaToImage = () => {
    if (!ref.naturalWidth || !ref.naturalHeight) return;
    const aspect = ref.naturalWidth / ref.naturalHeight;
    commit((draft) => {
      draft.workArea.height = Math.round((draft.workArea.width / aspect) * 100) / 100;
      draft.workArea.lockAspect = true;
      draft.reference.offsetX = 0;
      draft.reference.offsetY = 0;
      draft.reference.scale = 1;
    });
  };

  return (
    <SectionCard
      variant={variant}
      title={t('sections.reference')}
      icon={<IconPhoto size={13} />}
      description={t('reference.hint')}
      actions={
        ref.dataUrl ? (
          <Group gap={2} wrap="nowrap">
            <FileButton
              onChange={(file) => void loadFile(file)}
              accept="image/png,image/jpeg,image/webp"
            >
              {(props) => (
                <ActionIcon {...props} variant="subtle" size="sm" aria-label={t('reference.replace')}>
                  <IconUpload size={14} />
                </ActionIcon>
              )}
            </FileButton>
            <ActionIcon
              variant="subtle"
              size="sm"
              color="red"
              aria-label={t('reference.remove')}
              onClick={() =>
                commit((draft) => {
                  draft.reference = {
                    ...draft.reference,
                    dataUrl: undefined,
                    fileName: undefined,
                    naturalWidth: 0,
                    naturalHeight: 0,
                  };
                })
              }
            >
              <IconTrash size={14} />
            </ActionIcon>
          </Group>
        ) : null
      }
    >
      {ref.dataUrl ? (
        <>
          <Box
            style={{
              borderRadius: 8,
              overflow: 'hidden',
              background: 'rgba(0,0,0,0.25)',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <Image src={ref.dataUrl} alt={ref.fileName ?? ''} h={92} fit="contain" />
          </Box>
          <Group justify="space-between" gap={4}>
            <Text size="xs" c="dimmed">
              {t('reference.dimensions')}: {ref.naturalWidth} × {ref.naturalHeight} px
            </Text>
            <Text size="xs" c="dimmed">
              {t('reference.fitInfo', {
                w: fitted.width.toFixed(1),
                h: fitted.height.toFixed(1),
              })}
            </Text>
          </Group>
          <Checkbox
            size="xs"
            label={t('reference.visible')}
            checked={ref.visible}
            onChange={(event) =>
              commit((draft) => {
                draft.reference.visible = event.currentTarget.checked;
              })
            }
          />
          <Box>
            <Group justify="space-between">
              <Text size="xs">{t('reference.opacity')}</Text>
              <Text size="xs" c="dimmed" className="mono">
                {Math.round(ref.opacity * 100)}%
              </Text>
            </Group>
            <DeferredSlider
              size="xs"
              min={0.05}
              max={1}
              step={0.05}
              value={ref.opacity}
              onCommit={(value) =>
                commit((draft) => {
                  draft.reference.opacity = value;
                })
              }
            />
          </Box>
          <Group grow gap="xs">
            <NumberField
              label={t('reference.scale')}
              value={ref.scale}
              min={0.05}
              max={20}
              step={0.05}
              precision={2}
              suffix="×"
              onChange={(value) =>
                commit((draft) => {
                  draft.reference.scale = value;
                })
              }
            />
            <NumberField
              label={t('reference.offsetX')}
              value={ref.offsetX}
              min={-5000}
              max={5000}
              step={1}
              precision={1}
              suffix=" mm"
              onChange={(value) =>
                commit((draft) => {
                  draft.reference.offsetX = value;
                })
              }
            />
            <NumberField
              label={t('reference.offsetY')}
              value={ref.offsetY}
              min={-5000}
              max={5000}
              step={1}
              precision={1}
              suffix=" mm"
              onChange={(value) =>
                commit((draft) => {
                  draft.reference.offsetY = value;
                })
              }
            />
          </Group>
          <Button
            size="xs"
            variant="light"
            leftSection={<IconPhoto size={14} />}
            onClick={fitAreaToImage}
          >
            {t('reference.lockAreaToImage')}
          </Button>
        </>
      ) : (
        <Box
          className={`drop-zone${dragging ? ' dragging' : ''}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void loadFile(event.dataTransfer.files?.[0]);
          }}
        >
          <Stack gap={4} align="center">
            <IconUpload size={20} opacity={0.6} />
            <Text size="xs" fw={500}>
              {t('reference.upload')}
            </Text>
            <Text size="xs" c="dimmed">
              PNG · JPG · WebP
            </Text>
          </Stack>
        </Box>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(event) => {
          void loadFile(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }}
      />
      {ref.dataUrl ? (
        <Progress value={0} size={0} aria-hidden />
      ) : null}
    </SectionCard>
  );
}
