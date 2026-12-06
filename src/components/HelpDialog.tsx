import { Divider, Group, Kbd, Modal, Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../store/uiStore';

export function HelpDialog() {
  const { t } = useTranslation();
  const closeModal = useUIStore((state) => state.closeModal);

  const rows: [string, string][] = [
    [t('help.undo'), '⌘/Ctrl + Z'],
    [t('help.redo'), '⌘/Ctrl + Shift + Z'],
    [t('help.selectTool'), 'V'],
    [t('help.penTool'), 'P'],
    [t('help.arcTool'), 'A'],
    [t('help.panTool'), 'H'],
    [t('help.delete'), 'Delete / Backspace'],
    [t('help.escape'), 'Esc'],
    [t('help.enter'), 'Enter'],
    [t('help.mode2d'), '2'],
    [t('help.mode3d'), '3'],
    [t('help.fitView'), 'F'],
    [t('help.save'), '⌘/Ctrl + S'],
    [t('help.copySelection'), '⌘/Ctrl + C / V'],
    [t('help.duplicate'), '⌘/Ctrl + D'],
    [t('help.group'), '⌘/Ctrl + G / ⇧G'],
    [t('help.nudge'), 'Arrows / ⇧ + Arrows'],
    [t('help.join'), 'J'],
  ];

  return (
    <Modal opened onClose={closeModal} title={t('help.title')} size="md" centered>
      <Stack gap="md">
        <div>
          <Title order={6}>{t('help.howto')}</Title>
          <Text size="xs" c="dimmed" mt={4} lh={1.5}>
            {t('help.howtoText')}
          </Text>
        </div>
        <Divider />
        <div>
          <Title order={6} mb={6}>
            {t('help.shortcuts')}
          </Title>
          <Table withRowBorders={false} verticalSpacing={4} horizontalSpacing="xs">
            <Table.Tbody>
              {rows.map(([label, keys]) => (
                <Table.Tr key={label}>
                  <Table.Td>
                    <Text size="xs">{label}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end">
                      {keys.split(' + ').map((key) => (
                        <Kbd key={key} size="xs">
                          {key}
                        </Kbd>
                      ))}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
        <Divider />
        <Text size="xs" c="dimmed" lh={1.5}>
          {t('help.about')}
        </Text>
      </Stack>
    </Modal>
  );
}
