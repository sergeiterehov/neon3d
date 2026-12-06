import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useComputedColorScheme } from '@mantine/core';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';

export function SceneGrid() {
  const work = useProjectStore((state) => state.doc.workArea);
  const visible = useUIStore((state) => state.show.grid);
  const scheme = useComputedColorScheme('dark');
  const extent = Math.max(work.width, work.height) * 2.4;
  const cell = work.width > 350 ? 10 : work.width > 100 ? 5 : 1;
  const minorColor = scheme === 'dark' ? '#222a34' : '#d7dce2';
  const majorColor = scheme === 'dark' ? '#3a4654' : '#bcc5cf';

  const { minor, major } = useMemo(() => {
    const make = (size: number, divisions: number, color: string, opacity: number, z: number) => {
      const helper = new THREE.GridHelper(size, Math.max(2, divisions), color, color);
      helper.rotation.x = Math.PI / 2;
      helper.position.z = z;
      const material = helper.material as THREE.LineBasicMaterial;
      material.transparent = true;
      material.opacity = opacity;
      material.depthWrite = false;
      return helper;
    };
    return {
      minor: make(extent, Math.round(extent / cell), minorColor, 0.35, -0.38),
      major: make(extent, Math.max(2, Math.round(extent / (cell * 10))), majorColor, 0.55, -0.36),
    };
  }, [extent, cell, minorColor, majorColor]);

  useEffect(
    () => () => {
      for (const helper of [minor, major]) {
        helper.geometry.dispose();
        (helper.material as THREE.Material).dispose();
      }
    },
    [minor, major],
  );

  if (!visible) return null;
  return (
    <group>
      <primitive object={minor} />
      <primitive object={major} />
    </group>
  );
}
