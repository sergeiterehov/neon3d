import { useMemo } from 'react';
import { Group, Stack, Text, ThemeIcon } from '@mantine/core';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCircleCheck,
  IconInfoCircle,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { useModelStore } from '../../store/modelStore';
import { usePlanStore } from '../../store/planStore';
import { useProjectStore } from '../../store/projectStore';
import { useUIStore } from '../../store/uiStore';
import type { BuildWarning } from '../../types/project';

const order: Record<BuildWarning['severity'], number> = { error: 0, warning: 1, info: 2 };

export function ChecksSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const workerWarnings = useModelStore((state) => state.warnings);
  const selectPath = useProjectStore((state) => state.selectPath);
  const clearSelection = useProjectStore((state) => state.clearSelection);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const setSelectedRuler = useUIStore((state) => state.setSelectedRuler);
  const setSelectedPiece = useUIStore((state) => state.setSelectedPiece);
  const setRightTab = useUIStore((state) => state.setRightTab);

  // Clicking a warning opens the object it is about.
  const openTarget = (warning: BuildWarning) => {
    const target = warning.target;
    if (!target) return;
    if (target.kind === 'settings') {
      setRightTab(target.tab);
      return;
    }
    clearSelection();
    setSelectedRuler(null);
    setSelectedPiece(null);
    if (target.kind === 'cut') {
      setSelectedCut(target.id);
      setRightTab('seam');
      return;
    }
    setSelectedCut(null);
    selectPath(target.id, false);
    setRightTab('path');
  };

  const plan = usePlanStore((state) => state.plan);
  const planChecks = plan?.checks;
  const warnings = useMemo(() => {
    const all = [...(planChecks ?? []), ...workerWarnings];
    const unique = new Map<string, BuildWarning>();
    for (const warning of all) {
      unique.set(`${warning.code}:${warning.message}`, warning);
    }
    return Array.from(unique.values()).sort((a, b) => order[a.severity] - order[b.severity]);
  }, [planChecks, workerWarnings]);

  const errors = warnings.filter((w) => w.severity === 'error').length;
  const warns = warnings.filter((w) => w.severity === 'warning').length;

  return (
    <SectionCard
      variant={variant}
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
            const clickable = !!warning.target;
            return (
              <div
                className="check-row"
                key={`${warning.code}-${index}`}
                onClick={clickable ? () => openTarget(warning) : undefined}
                role={clickable ? 'button' : undefined}
                tabIndex={clickable ? 0 : undefined}
                onKeyDown={
                  clickable
                    ? (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openTarget(warning);
                        }
                      }
                    : undefined
                }
                style={clickable ? { cursor: 'pointer' } : undefined}
              >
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
