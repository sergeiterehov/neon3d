/* eslint-disable react-hooks/immutability -- Three.js textures are configured imperatively */
import { Suspense, useEffect, useMemo } from 'react';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { fittedImageSize } from '../lib/image';

interface ReferenceMeshProps {
  url: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
}

function ReferenceMesh({ url, width, height, offsetX, offsetY, opacity }: ReferenceMeshProps) {
  const texture = useTexture(url);
  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }, [texture]);
  return (
    <mesh position={[offsetX, offsetY, -0.2]} renderOrder={0}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={opacity}
        depthWrite={false}
        toneMapped={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function ReferencePlane() {
  const reference = useProjectStore((state) => state.doc.reference);
  const work = useProjectStore((state) => state.doc.workArea);
  const visible = useUIStore((state) => state.show.reference);
  const size = useMemo(
    () =>
      fittedImageSize(
        reference.naturalWidth,
        reference.naturalHeight,
        work.width,
        work.height,
        reference.scale,
      ),
    [reference.naturalWidth, reference.naturalHeight, reference.scale, work.width, work.height],
  );

  if (!visible || !reference.visible || !reference.dataUrl || size.width <= 0) return null;

  return (
    <Suspense fallback={null}>
      <ReferenceMesh
        url={reference.dataUrl}
        width={size.width}
        height={size.height}
        offsetX={reference.offsetX}
        offsetY={reference.offsetY}
        opacity={reference.opacity}
      />
    </Suspense>
  );
}
