import type { ReactNode } from 'react';
import { Group, Paper, Stack, Text, ThemeIcon } from '@mantine/core';

interface SectionCardProps {
  title: string;
  icon?: ReactNode;
  actions?: ReactNode;
  description?: string;
  children: ReactNode;
}

export function SectionCard({ title, icon, actions, description, children }: SectionCardProps) {
  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Group gap={7} wrap="nowrap">
            {icon ? (
              <ThemeIcon size="sm" variant="light" color="teal">
                {icon}
              </ThemeIcon>
            ) : null}
            <Text className="section-title">{title}</Text>
          </Group>
          {actions}
        </Group>
        {description ? (
          <Text size="xs" c="dimmed" lh={1.35}>
            {description}
          </Text>
        ) : null}
        <Stack gap="xs">{children}</Stack>
      </Stack>
    </Paper>
  );
}
