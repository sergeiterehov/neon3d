import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';

export function WorkAreaGuides() {
  const work = useProjectStore((state) => state.doc.workArea);
  const visible = useUIStore((state) => state.show.guides);
  const w = work.width / 2;
  const h = work.height / 2;
  const outline = useMemo<[number, number, number][]>(
    () => [
      [-w, -h, 0.02],
      [w, -h, 0.02],
      [w, h, 0.02],
      [-w, h, 0.02],
      [-w, -h, 0.02],
    ],
    [w, h],
  );

  if (!visible) return null;

  return (
    <group>
      <Line
        points={outline}
        color="#44c2b2"
        lineWidth={1.2}
        dashed
        dashSize={4}
        gapSize={3}
        transparent
        opacity={0.85}
        depthTest={false}
        renderOrder={10}
      />
      <Line
        points={[
          [-w, 0, 0.015],
          [w, 0, 0.015],
        ]}
        color="#5b8def"
        lineWidth={0.8}
        dashed
        dashSize={2}
        gapSize={3}
        transparent
        opacity={0.35}
        depthTest={false}
        renderOrder={9}
      />
      <Line
        points={[
          [0, -h, 0.015],
          [0, h, 0.015],
        ]}
        color="#5b8def"
        lineWidth={0.8}
        dashed
        dashSize={2}
        gapSize={3}
        transparent
        opacity={0.35}
        depthTest={false}
        renderOrder={9}
      />
    </group>
  );
}
