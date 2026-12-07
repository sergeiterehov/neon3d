import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { bandsFromSubpaths, trimBandsPerPath } from '../geometry/strips';
import { effectivePathColor } from '../path/colors';
import { shapesGeometry } from './faceGeometry';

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
  const tape = useUIStore((state) => state.show.tape);

  const strips = useMemo<GlowStrip[]>(() => {
    if (!glow || !tape || mode !== '3d') return [];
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
      const sourceIndex = doc.subpaths.findIndex((item) => item.id === band.id);
      const subpath = doc.subpaths[sourceIndex];
      const color = subpath ? effectivePathColor(doc, subpath, sourceIndex) : '#93a4b8';
      return {
        id: band.id,
        color,
        core: shapesGeometry(coreFaces[index] ?? [], zBase + 0.04),
        halo: shapesGeometry(haloFaces[index] ?? [], zBase + 0.02),
      };
    });
  }, [doc, glow, mode, tape]);

  useEffect(
    () => () => {
      for (const strip of strips) {
        strip.core?.dispose();
        strip.halo?.dispose();
      }
    },
    [strips],
  );

  if (!glow || !tape || mode !== '3d' || strips.length === 0) return null;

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
