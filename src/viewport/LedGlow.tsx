import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { differenceFaces, strokePath } from '../geometry/clipper';
import { bandsFromSubpaths, trimBandsPerPath } from '../geometry/strips';
import { effectivePathColor } from '../path/colors';
import { stripRemainder } from '../path/remainder';
import { extrudedGeometry, shapesGeometry } from './faceGeometry';

interface GlowStrip {
  id: string;
  color: string;
  body: THREE.BufferGeometry | null;
  halo: THREE.BufferGeometry | null;
  weakBody: THREE.BufferGeometry | null;
  weakHalo: THREE.BufferGeometry | null;
}

/** Neon tape in 3D: the strip body itself plus its glow, dimmer on the uneven tail. */
export function LedGlow() {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const glow = useUIStore((state) => state.show.glow);
  const tape = useUIStore((state) => state.show.tape);

  const strips = useMemo<GlowStrip[]>(() => {
    if (!tape || mode !== '3d') return [];
    const width = Math.max(doc.tape.width, 0.5);
    const height = Math.max(doc.tape.height, 0.4);
    const stripsOnly = doc.subpaths.filter((subpath) => subpath.kind !== 'construction');
    const coreBands = bandsFromSubpaths(stripsOnly, width, 0.2);
    const haloBands = bandsFromSubpaths(stripsOnly, width * 2.6, 0.3);
    const coreFaces = doc.stripAutoSplit
      ? trimBandsPerPath(coreBands)
      : coreBands.map((band) => band.faces);
    const haloFaces = doc.stripAutoSplit
      ? trimBandsPerPath(haloBands)
      : haloBands.map((band) => band.faces);
    const zBottom = doc.base.thickness - doc.base.channelDepth;
    const zTop = zBottom + height;
    return coreBands.map((band, index) => {
      const sourceIndex = doc.subpaths.findIndex((item) => item.id === band.id);
      const subpath = doc.subpaths[sourceIndex];
      const color = subpath ? effectivePathColor(doc, subpath, sourceIndex) : '#93a4b8';
      const remainder = subpath
        ? stripRemainder(
            subpath,
            doc.tape.cutPitch,
            subpath.seamOffset,
            2,
            doc.tape.cutTolerance,
          )
        : null;
      const tail =
        remainder && remainder.points.length >= 2
          ? strokePath(remainder.points, width, false, 'butt')
          : [];
      const haloWidth = width * 2.6;
      const tailHalo =
        remainder && remainder.points.length >= 2
          ? strokePath(remainder.points, haloWidth, false, 'butt')
          : [];
      const core = coreFaces[index] ?? [];
      const haloFacesOfStrip = haloFaces[index] ?? [];
      // The uneven tail glows at half strength instead of being lit like the rest.
      const strongCore = tail.length > 0 ? differenceFaces(core, tail) : core;
      const strongHalo =
        tailHalo.length > 0 ? differenceFaces(haloFacesOfStrip, tailHalo) : haloFacesOfStrip;
      return {
        id: band.id,
        color,
        body: extrudedGeometry(strongCore, zBottom, height),
        halo: glow ? shapesGeometry(strongHalo, zTop + 0.02) : null,
        weakBody: tail.length > 0 ? extrudedGeometry(tail, zBottom, height) : null,
        weakHalo: glow && tailHalo.length > 0 ? shapesGeometry(tailHalo, zTop + 0.02) : null,
      };
    });
  }, [doc, glow, mode, tape]);

  useEffect(
    () => () => {
      for (const strip of strips) {
        strip.body?.dispose();
        strip.halo?.dispose();
        strip.weakBody?.dispose();
        strip.weakHalo?.dispose();
      }
    },
    [strips],
  );

  if (!tape || mode !== '3d' || strips.length === 0) return null;

  return (
    <group>
      {strips.map((strip) => (
        <group key={strip.id}>
          {strip.halo ? (
            <mesh geometry={strip.halo} renderOrder={9} raycast={() => null}>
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
          {strip.weakHalo ? (
            <mesh geometry={strip.weakHalo} renderOrder={9} raycast={() => null}>
              <meshBasicMaterial
                color={strip.color}
                transparent
                opacity={0.1}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          ) : null}
          {strip.body ? (
            <mesh geometry={strip.body} renderOrder={10} raycast={() => null}>
              <meshStandardMaterial
                color={strip.color}
                emissive={new THREE.Color(strip.color)}
                emissiveIntensity={0.7}
                roughness={0.35}
                metalness={0}
                transparent
                opacity={0.96}
              />
            </mesh>
          ) : null}
          {strip.weakBody ? (
            <mesh geometry={strip.weakBody} renderOrder={10} raycast={() => null}>
              <meshStandardMaterial
                color={strip.color}
                emissive={new THREE.Color(strip.color)}
                emissiveIntensity={0.3}
                roughness={0.45}
                metalness={0}
                transparent
                opacity={0.8}
              />
            </mesh>
          ) : null}
        </group>
      ))}
    </group>
  );
}
