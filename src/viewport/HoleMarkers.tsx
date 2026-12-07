import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';

export function HoleMarkers() {
  const doc = useProjectStore((state) => state.doc);
  const show = useUIStore((state) => state.show.holes);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);
  const plan = usePlanStore((state) => state.plan);
  const z = doc.base.thickness + 0.18;
  const radius = Math.max(0.2, doc.tape.holeDiameter / 2);

  const vertices = useMemo(() => {
    const holes = plan?.holes ?? [];
    const data: number[] = [];
    const steps = 28;
    for (const hole of holes) {
      for (let i = 0; i < steps; i += 1) {
        const a0 = (i / steps) * Math.PI * 2;
        const a1 = ((i + 1) / steps) * Math.PI * 2;
        data.push(
          hole.x + Math.cos(a0) * radius,
          hole.y + Math.sin(a0) * radius,
          z,
          hole.x + Math.cos(a1) * radius,
          hole.y + Math.sin(a1) * radius,
          z,
        );
      }
      data.push(hole.x - 1, hole.y, z, hole.x + 1, hole.y, z, hole.x, hole.y - 1, z, hole.x, hole.y + 1, z);
    }
    return new Float32Array(data);
  }, [plan, radius, z]);

  const geometry = useMemo(() => {
    if (vertices.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geo.computeBoundingSphere();
    return geo;
  }, [vertices]);

  useEffect(() => () => geometry?.dispose(), [geometry]);

  if (!show || !geometry || vertices.length === 0) return null;
  return (
    <lineSegments geometry={geometry} renderOrder={31}>
      <lineBasicMaterial
        color="#ff8b7a"
        transparent
        opacity={0.95 * overlayOpacity}
        depthTest={false}
      />
    </lineSegments>
  );
}
