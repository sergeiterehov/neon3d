import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { bandsFromSubpaths, trimBandsPerPath } from '../geometry/strips';
import { rootSourceId } from '../path/clones';
import { shapesGeometry } from './faceGeometry';

const PALETTE = ['#ff4fd8', '#4fe3ff', '#ffe14f', '#8cff4f', '#ff8a4f', '#b18cff'];

interface GlowStrip {
  id: string;
  color: string;
  core: THREE.BufferGeometry | null;
  halo: THREE.BufferGeometry | null;
}

/** Optional neon glow preview of the LED strips in 3D. */
export function LedGlow() {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const glow = useUIStore((state) => state.show.glow);

  const strips = useMemo<GlowStrip[]>(() => {
    if (!glow || mode !== '3d') return [];
    const width = Math.max(doc.tape.width, 0.5);
    const stripsOnly = doc.subpaths.filter((subpath) => subpath.kind !== 'construction');
    const coreBands = bandsFromSubpaths(stripsOnly, width, 0.2);
    const haloBands = bandsFromSubpaths(stripsOnly, width * 2.6, 0.3);
    const coreFaces = doc.stripAutoSplit
      ? trimBandsPerPath(coreBands)
      : coreBands.map((band) => band.faces);
    const haloFaces = doc.stripAutoSplit
      ? trimBandsPerPath(haloBands)
      : haloBands.map((band) => band.faces);
    const zBase =
      doc.base.thickness - doc.base.channelDepth + Math.max(doc.tape.height, 0.4);
    return coreBands.map((band, index) => {
      const rootId = rootSourceId(doc.subpaths, band.id) ?? band.id;
      const source = doc.subpaths.find((item) => item.id === rootId);
      const color = source?.color ?? PALETTE[index % PALETTE.length];
      return {
        id: band.id,
        color,
        core: shapesGeometry(coreFaces[index] ?? [], zBase + 0.04),
        halo: shapesGeometry(haloFaces[index] ?? [], zBase + 0.02),
      };
    });
  }, [doc, glow, mode]);

  useEffect(
    () => () => {
      for (const strip of strips) {
        strip.core?.dispose();
        strip.halo?.dispose();
      }
    },
    [strips],
  );

  if (!glow || mode !== '3d' || strips.length === 0) return null;

  return (
    <group>
      {strips.map((strip) => (
        <group key={strip.id}>
          {strip.halo ? (
            <mesh geometry={strip.halo} renderOrder={8} raycast={() => null}>
              <meshBasicMaterial
                color={strip.color}
                transparent
                opacity={0.2}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          ) : null}
          {strip.core ? (
            <mesh geometry={strip.core} renderOrder={9} raycast={() => null}>
              <meshBasicMaterial
                color={strip.color}
                transparent
                opacity={0.9}
                blending={THREE.NormalBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          ) : null}
        </group>
      ))}
    </group>
  );
}
