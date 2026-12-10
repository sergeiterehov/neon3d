import { Group, SegmentedControl, Text } from '@mantine/core';
import { IconRoute } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SectionCard, type SectionVariant } from '../SectionCard';
import { NumberField } from '../NumberField';
import { Hint } from '../Hint';
import { useProjectStore } from '../../store/projectStore';
import { isOutlinePath } from '../../path/route';
import type { TapeRouteMode } from '../../types/project';

/** How the tape reaches the plate: routing, channel fit, wire holes. */
export function TapeRoutingSection({ variant }: { variant?: SectionVariant } = {}) {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const commit = useProjectStore((state) => state.commit);
  const setTapeRouteMode = useProjectStore((state) => state.setTapeRouteMode);
  const setTapeOutlineSize = useProjectStore((state) => state.setTapeOutlineSize);
  const tape = doc.tape;
  const channelWidth =
    doc.base.channelWidthMode === 'auto'
      ? tape.width + tape.channelClearance * 2
      : doc.base.channelWidth;
  const outlineCount = doc.subpaths.filter((subpath) => isOutlinePath(doc, subpath)).length;

  return (
    <SectionCard
      variant={variant}
      title={t('tape.route')}
      icon={<IconRoute size={13} />}
      description={t('tape.routeHint')}
    >
      <SegmentedControl
        size="xs"
        fullWidth
        value={tape.routeMode}
        onChange={(value) => setTapeRouteMode(value as TapeRouteMode)}
        data={[
          { value: 'center', label: t('tape.routeCenter') },
          { value: 'outline', label: t('tape.routeOutline') },
        ]}
      />
      {tape.routeMode === 'outline' ? (
        <NumberField
          label={
            <Group gap={4} wrap="nowrap">
              {t('tape.outlineSize')}
              <Hint text={t('tape.outlineHint', { count: outlineCount })} />
            </Group>
          }
          value={tape.outlineSize}
          min={0.5}
          max={200}
          step={0.5}
          precision={1}
          suffix=" mm"
          onChange={setTapeOutlineSize}
        />
      ) : null}
      <Group grow gap="xs">
        <NumberField
          label={t('tape.holeDiameter')}
          value={tape.holeDiameter}
          min={0}
          max={30}
          step={0.5}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.holeDiameter = value;
            })
          }
        />
        <NumberField
          label={t('tape.clearance')}
          value={tape.channelClearance}
          min={0}
          max={3}
          step={0.05}
          precision={2}
          suffix=" mm"
          onChange={(value) =>
            commit((draft) => {
              draft.tape.channelClearance = value;
            })
          }
        />
      </Group>
      <Text size="xs" c="dimmed" className="mono">
        {t('base.channelWidth')}: {channelWidth.toFixed(2)} mm
      </Text>
      <div>
        <Text size="xs" mb={4}>
          {t('tape.defaultHoleMode')}
        </Text>
        <SegmentedControl
          size="xs"
          fullWidth
          value={tape.defaultHoleMode}
          onChange={(value) =>
            commit((draft) => {
              draft.tape.defaultHoleMode = value as 'both' | 'start';
            })
          }
          data={[
            { value: 'both', label: t('tape.holeBoth') },
            { value: 'start', label: t('tape.holeStart') },
          ]}
        />
      </div>
    </SectionCard>
  );
}
