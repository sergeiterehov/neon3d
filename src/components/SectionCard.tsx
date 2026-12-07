import type { ReactNode } from 'react';
import { ActionIcon, Group, Paper, Stack, Text, ThemeIcon, Tooltip } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';

export type SectionVariant = 'card' | 'panel' | 'sub' | 'plain';

interface SectionCardProps {
  title: string;
  icon?: ReactNode;
  actions?: ReactNode;
  description?: string;
  children: ReactNode;
  /**
   * card = bare card inside a section, panel = tab content with a title,
   * sub = subsection of a tab (subtitle only), plain = content only.
   */
  variant?: SectionVariant;
}

export function SectionCard({
  title,
  icon,
  actions,
  description,
  children,
  variant = 'card',
}: SectionCardProps) {
  if (variant === 'plain') {
    return <Stack gap="xs">{children}</Stack>;
  }

  const header = (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Group gap={7} wrap="nowrap">
        {variant === 'card' && icon ? (
          <ThemeIcon size="sm" variant="light" color="teal">
            {icon}
          </ThemeIcon>
        ) : null}
        <Text className={variant === 'sub' ? 'section-subtitle' : 'section-title'}>{title}</Text>
        {description ? (
          <Tooltip label={description} withArrow multiline maw={260} position="bottom-start">
            <ActionIcon size="xs" variant="subtle" color="gray" aria-label={description}>
              <IconInfoCircle size={13} />
            </ActionIcon>
          </Tooltip>
        ) : null}
      </Group>
      {actions}
    </Group>
  );

  const body = <Stack gap="xs">{children}</Stack>;
  if (variant === 'panel' || variant === 'sub') {
    return (
      <Stack gap="sm">
        {header}
        {body}
      </Stack>
    );
  }
  return (
    <Paper p="sm" radius="md" bg="light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-8))">
      <Stack gap="xs">
        {header}
        {body}
      </Stack>
    </Paper>
  );
}
