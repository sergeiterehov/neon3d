import { useMemo } from 'react';
import { Group, Stack, Text, ThemeIcon } from '@mantine/core';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCircleCheck,
  IconInfoCircle,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard } from '../SectionCard';
import { useProjectStore } from '../../store/projectStore';
import { useModelStore } from '../../store/modelStore';
import { collectChecks } from '../../geometry/checks';
import { computeHoles, computeStripMetrics } from '../../path/strip';
import type { BuildWarning } from '../../types/project';

const order: Record<BuildWarning['severity'], number> = { error: 0, warning: 1, info: 2 };

export function ChecksSection() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const workerWarnings = useModelStore((state) => state.warnings);

  const warnings = useMemo(() => {
    const holes = computeHoles(doc);
    const metrics = doc.subpaths.map((subpath) =>
      computeStripMetrics(subpath, doc.tape.cutPitch, subpath.seamOffset),
    );
    const checks = collectChecks(doc, holes, metrics);
    const all = [...checks, ...workerWarnings];
    const unique = new Map<string, BuildWarning>();
    for (const warning of all) {
      unique.set(`${warning.code}:${warning.message}`, warning);
    }
    return Array.from(unique.values()).sort((a, b) => order[a.severity] - order[b.severity]);
  }, [doc, workerWarnings]);

  const errors = warnings.filter((w) => w.severity === 'error').length;
  const warns = warnings.filter((w) => w.severity === 'warning').length;

  return (
    <SectionCard
      title={t('checks.title')}
      icon={<IconCircleCheck size={13} />}
      actions={
        <Group gap={4}>
          {errors > 0 ? (
            <Text size="xs" c="red.4" fw={600}>
              {errors} {t('checks.errors')}
            </Text>
          ) : null}
          {warns > 0 ? (
            <Text size="xs" c="orange.4" fw={600}>
              {warns} {t('checks.warnings')}
            </Text>
          ) : null}
        </Group>
      }
    >
      {warnings.length === 0 ? (
        <Group gap={6}>
          <ThemeIcon size="sm" variant="light" color="teal">
            <IconCircleCheck size={14} />
          </ThemeIcon>
          <Text size="xs">{t('checks.ok')}</Text>
        </Group>
      ) : (
        <Stack gap={0}>
          {warnings.map((warning, index) => {
            const Icon =
              warning.severity === 'error'
                ? IconAlertCircle
                : warning.severity === 'warning'
                  ? IconAlertTriangle
                  : IconInfoCircle;
            const color =
              warning.severity === 'error' ? 'red' : warning.severity === 'warning' ? 'orange' : 'blue';
            const label = t(`checks.${warning.code}`, { defaultValue: warning.message });
            return (
              <div className="check-row" key={`${warning.code}-${index}`}>
                <ThemeIcon size="sm" variant="light" color={color}>
                  <Icon size={14} />
                </ThemeIcon>
                <div className="check-text">
                  <Text size="xs" fw={500}>
                    {label}
                  </Text>

                </div>
              </div>
            );
          })}
        </Stack>
      )}
    </SectionCard>
  );
}
