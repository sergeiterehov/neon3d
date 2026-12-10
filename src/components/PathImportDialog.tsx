import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { parseSvgInput, transformImportedSubpaths } from '../path/svgImport';
import { pathToString } from '../path/parse';
import { boundsOfSubpaths, totalLength } from '../path/segments';

export function PathImportDialog() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const setSubpaths = useProjectStore((state) => state.setSubpaths);
  const setActiveSubpath = useProjectStore((state) => state.setActiveSubpath);
  const closeModal = useUIStore((state) => state.closeModal);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'fit' | 'factor' | 'native'>('fit');
  const [factor, setFactor] = useState(1);
  const [flipY, setFlipY] = useState(true);
  const [center, setCenter] = useState(true);

  const parsed = useMemo(() => (input.trim() ? parseSvgInput(input) : null), [input]);
  const preview = useMemo(() => {
    if (!parsed || parsed.subpaths.length === 0) return null;
    return transformImportedSubpaths(
      parsed.subpaths,
      { mode, factor, flipY, center, workArea: doc.workArea, margin: 0.04 },
      parsed.unitScale,
    );
  }, [parsed, mode, factor, flipY, center, doc.workArea]);

  const previewBounds = preview ? boundsOfSubpaths(preview) : null;
  const previewLength = preview ? totalLength(preview) : 0;
  const closedCount = preview?.filter((sp) => sp.closed).length ?? 0;
  const w = doc.workArea.width;
  const h = doc.workArea.height;

  const apply = () => {
    if (!preview || preview.length === 0) return;
    setSubpaths(preview);
    setActiveSubpath(preview[0]?.id ?? null);
    closeModal();
  };

  return (
    <Modal
      opened
      onClose={closeModal}
      title={t('svg.title')}
      size="lg"
      centered
      overlayProps={{ blur: 3 }}
    >
      <Stack gap="sm">
        <Textarea
          label={t('svg.label')}
          placeholder={t('svg.placeholder')}
          value={input}
          onChange={(event) => setInput(event.currentTarget.value)}
          minRows={4}
          maxRows={8}
          autosize
          data-autofocus
          styles={{
            input: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12 },
          }}
        />
        <Group grow align="flex-end">
          <div>
            <Text className="field-label" mb={4}>
              {t('svg.scaleMode')}
            </Text>
            <SegmentedControl
              size="xs"
              fullWidth
              value={mode}
              onChange={(value) => setMode(value as 'fit' | 'factor' | 'native')}
              data={[
                { value: 'fit', label: t('svg.fit') },
                { value: 'factor', label: t('svg.factor') },
                { value: 'native', label: t('svg.native') },
              ]}
            />
          </div>
          <NumberInput
            size="xs"
            label={t('svg.factor')}
            value={factor}
            onChange={(value) => {
              const next = typeof value === 'number' ? value : Number.parseFloat(String(value));
              if (Number.isFinite(next) && next > 0) setFactor(next);
            }}
            min={0.001}
            max={100}
            step={0.1}
            decimalScale={4}
            disabled={mode !== 'factor'}
            suffix="×"
          />
        </Group>
        <Group gap="lg">
          <Checkbox
            size="xs"
            label={t('svg.flipY')}
            checked={flipY}
            onChange={(event) => setFlipY(event.currentTarget.checked)}
          />
          <Checkbox
            size="xs"
            label={t('svg.center')}
            checked={center}
            onChange={(event) => setCenter(event.currentTarget.checked)}
            disabled={mode === 'fit'}
          />
        </Group>

        {parsed && parsed.warnings.length > 0 ? (
          <Alert color="yellow" variant="light" icon={<IconAlertTriangle size={16} />}>
            <Stack gap={2}>
              {parsed.warnings.slice(0, 4).map((warning) => (
                <Text key={warning} size="xs">
                  {warning}
                </Text>
              ))}
            </Stack>
          </Alert>
        ) : null}

        <div
          style={{
            border: '1px solid var(--mantine-color-default-border)',
            borderRadius: 8,
            background: 'light-dark(var(--mantine-color-gray-0), rgba(0,0,0,0.25))',
            overflow: 'hidden',
          }}
        >
          <svg
            viewBox={`${-w / 2 - w * 0.05} ${-h / 2 - h * 0.05} ${w * 1.1} ${h * 1.1}`}
            style={{ width: '100%', height: 190, display: 'block' }}
            role="img"
            aria-label={t('svg.preview')}
          >
            <defs>
              <pattern
                id="preview-grid"
                width={w / 20}
                height={h / 20}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M ${w / 20} 0 L 0 0 0 ${h / 20}`}
                  fill="none"
                  stroke="var(--mantine-color-gray-3)"
                  strokeOpacity={0.25}
                  strokeWidth={0.5}
                />
              </pattern>
            </defs>
            <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="url(#preview-grid)" />
            <rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              fill="none"
              stroke="var(--mantine-color-teal-5)"
              strokeDasharray="4 3"
              strokeWidth={1}
            />
            <line
              x1={-w / 2}
              y1={0}
              x2={w / 2}
              y2={0}
              stroke="var(--mantine-color-gray-4)"
              strokeOpacity={0.4}
              strokeWidth={0.6}
            />
            <line
              x1={0}
              y1={-h / 2}
              x2={0}
              y2={h / 2}
              stroke="var(--mantine-color-gray-4)"
              strokeOpacity={0.4}
              strokeWidth={0.6}
            />
            {preview ? (
              <g transform="scale(1,-1)">
                <path
                  d={pathToString(preview)}
                  fill="var(--mantine-color-teal-5)"
                  fillOpacity={0.18}
                  stroke="var(--mantine-color-teal-4)"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  fillRule="evenodd"
                />
              </g>
            ) : null}
          </svg>
        </div>

        <Group justify="space-between" align="flex-end">
          <div>
            {preview && previewBounds ? (
              <Text size="xs" c="dimmed" className="mono">
                {t('svg.info', {
                  subpaths: preview.length,
                  closed: closedCount,
                  open: preview.length - closedCount,
                })}
                {' · '}
                {t('svg.length')} {previewLength.toFixed(1)} mm
                {' · '}
                {t('svg.bbox')} {(previewBounds.maxX - previewBounds.minX).toFixed(1)} ×{' '}
                {(previewBounds.maxY - previewBounds.minY).toFixed(1)} mm
              </Text>
            ) : (
              <Text size="xs" c="dimmed">
                {input.trim() ? t('svg.noPath') : t('svg.replaceHint')}
              </Text>
            )}
          </div>
          <Group gap="xs">
            <Button variant="default" size="sm" onClick={closeModal}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              leftSection={<IconCheck size={15} />}
              disabled={!preview || preview.length === 0}
              onClick={apply}
            >
              {t('svg.apply')}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
