import { ActionIcon, Group, Text, Tooltip } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/** Non-native hint shown in a tooltip instead of a permanent paragraph. */
export function Hint({ text, size = 13, maw = 280 }: { text: string; size?: number; maw?: number }) {
  return (
    <Tooltip label={text} withArrow multiline maw={maw} position="bottom-start">
      <ActionIcon size="xs" variant="subtle" color="gray" aria-label={text}>
        <IconInfoCircle size={size} />
      </ActionIcon>
    </Tooltip>
  );
}

/** Field caption with the same weight as an input label, optionally with a hint. */
export function FieldLabel({
  children,
  hint,
  mb,
}: {
  children: ReactNode;
  hint?: string;
  mb?: number;
}) {
  return (
    <Group gap={4} wrap="nowrap" mb={mb}>
      <Text className="field-label">{children}</Text>
      {hint ? <Hint text={hint} /> : null}
    </Group>
  );
}
