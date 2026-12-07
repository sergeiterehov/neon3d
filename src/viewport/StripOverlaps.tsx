import { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { ringSegments, ringsOf, shapesGeometry } from './faceGeometry';

/** Red highlight of LED strip crossings shown while auto-split is disabled. */
export function StripOverlaps() {
  const doc = useProjectStore((state) => state.doc);
  const show = useUIStore((state) => state.show.overlaps);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);

  const zFill = doc.base.thickness + 0.1;
  const zLine = doc.base.thickness + 0.12;

  const plan = usePlanStore((state) => state.plan);
  const overlaps = useMemo(() => {
    if (doc.stripAutoSplit || !show || doc.subpaths.length < 2) return [];
    return plan?.overlaps ?? [];
  }, [doc.stripAutoSplit, doc.subpaths.length, plan, show]);

  const fill = useMemo(() => shapesGeometry(overlaps, zFill), [overlaps, zFill]);
  const lines = useMemo(() => ringSegments(ringsOf(overlaps), zLine), [overlaps, zLine]);

  useEffect(
    () => () => {
      fill?.dispose();
    },
    [fill],
  );

  if (!show || doc.stripAutoSplit || overlaps.length === 0) return null;

  return (
    <group>
      {fill ? (
        <mesh geometry={fill} renderOrder={22}>
          <meshBasicMaterial
            color="#ff2f2f"
            transparent
            opacity={0.68 * overlayOpacity}
            depthWrite={false}
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>
      ) : null}
      {lines.length > 0 ? (
        <Line
          points={lines}
          segments
          color="#ff4d4d"
          lineWidth={1.8}
          transparent
          opacity={0.95 * overlayOpacity}
          depthTest={false}
          renderOrder={23}
        />
      ) : null}
    </group>
  );
}
