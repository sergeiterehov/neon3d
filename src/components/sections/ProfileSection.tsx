import { Stack, Text } from '@mantine/core';
import { IconBoxMultiple } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { ProfileDiagram } from './ProfileDiagram';

export function ProfileSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  return (
    <SectionCard
      variant={variant}
      title={t('sections.profile')}
      icon={<IconBoxMultiple size={13} />}
    >
      <Stack gap={4}>
        <ProfileDiagram />
        <Text fz={10} c="dimmed">
          {t('profile.hint')}
        </Text>
      </Stack>
    </SectionCard>
  );
}
