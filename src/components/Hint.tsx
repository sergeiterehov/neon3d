import { ActionIcon, Tooltip } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';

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
