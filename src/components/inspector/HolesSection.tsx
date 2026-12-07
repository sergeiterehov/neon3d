import { useMemo } from 'react';
import { Badge, Paper, Stack, Text } from '@mantine/core';
import { IconCircleDot } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { useProjectStore } from '../../store/projectStore';
import { usePlanStore } from '../../store/planStore';

export function HolesSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const plan = usePlanStore((state) => state.plan);
  const holes = useMemo(() => plan?.holes ?? [], [plan]);

  return (
    <SectionCard
      variant={variant}
      title={t('holes.title')}
      icon={<IconCircleDot size={13} />}
      actions={
        <Badge size="xs" variant="light" color={holes.length > 0 ? 'teal' : 'gray'}>
          {t('holes.count', { count: holes.length })}
        </Badge>
      }
    >
      {holes.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('holes.empty')}
        </Text>
      ) : (
        <Stack gap={4}>
          {holes.map((hole, index) => {
            const subpath = doc.subpaths.find((sp) => sp.id === hole.subpathId);
            const position = subpath?.closed
              ? t('holes.atSeam')
              : hole.at < 0.01
                ? t('holes.atStart')
                : t('holes.atEnd');
            return (
              <Paper key={`${hole.subpathId}-${index}`} p={5} radius="sm" bg="var(--mantine-color-default-hover)">
                <Stack gap={0}>
                  <Text size="xs" fw={500}>
                    {index + 1}. {position}
                  </Text>
                  <Text size="xs" c="dimmed" className="mono">
                    X {hole.x.toFixed(2)} · Y {hole.y.toFixed(2)} mm · Ø{' '}
                    {doc.tape.holeDiameter.toFixed(2)}
                  </Text>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}
    </SectionCard>
  );
}
