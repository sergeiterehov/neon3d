import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { differenceFaces, strokePath, type FacePoly } from '../geometry/clipper';
import { runRemainder } from '../path/remainder';
import { computeTapeRuns } from '../geometry/runs';
import { extrudedGeometry, shapesGeometry } from './faceGeometry';

/**
 * Nested halos: every layer is a wider band contributing less light, so the glow builds
 * up next to the tape and fades into the background instead of reading as one flat
 * translucent rectangle.
 */
const GLOW_LAYERS = [
  { grow: 1.05, opacity: 0.34 },
  { grow: 1.12, opacity: 0.22 },
  { grow: 1.22, opacity: 0.15 },
  { grow: 1.36, opacity: 0.1 },
  { grow: 1.55, opacity: 0.062 },
  { grow: 1.85, opacity: 0.036 },
  { grow: 2.3, opacity: 0.02 },
] as const;

interface GlowLayer {
  geometry: THREE.BufferGeometry | null;
  weak: THREE.BufferGeometry | null;
  opacity: number;
}

interface GlowStrip {
  id: string;
  color: string;
  body: THREE.BufferGeometry | null;
  weakBody: THREE.BufferGeometry | null;
  layers: GlowLayer[];
}

/** Neon tape in 3D: the strip body itself plus its glow, dimmer on the uneven tail. */
export function LedGlow() {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const view = useProjectStore((state) => state.doc.view);
  const glow = view.layers.glow;
  const tape = view.layers.tape;
  const dragging = useUIStore((state) => state.dragging);
  // The 3D model waits for the end of a drag, so the glow does too: extruding every
  // run and its halos anew for each pointer position would stall the frame.
  const [settled, setSettled] = useState(doc);
  // Adjusting state during render (not in an effect) keeps the last settled document
  // without an extra pass.
  if (!dragging && settled !== doc) setSettled(doc);
  const source = dragging ? settled : doc;

  const strips = useMemo<GlowStrip[]>(() => {
    if (!tape || mode !== '3d') return [];
    const width = Math.max(source.tape.width, 0.5);
    const height = Math.max(source.tape.height, 0.4);
    const zBottom = source.base.thickness - source.base.channelDepth;
    const zTop = zBottom + height;

    /**
     * One tape strip: a lit body plus nested halos when the glow is on. The
     * uneven tail glows at half strength instead of being lit like the rest.
     */
    const strip = (
      id: string,
      color: string,
      ring: { x: number; y: number }[],
      closed: boolean,
      tailRing: { x: number; y: number }[],
    ): GlowStrip => {
      const tailOf = (bandWidth: number): FacePoly[] =>
        tailRing.length >= 2 ? strokePath(tailRing, bandWidth, false, 'butt') : [];
      const core = strokePath(ring, width, closed, 'butt');
      const tail = tailOf(width);
      const strongCore = tail.length > 0 ? differenceFaces(core, tail) : core;
      return {
        id,
        color,
        body: extrudedGeometry(strongCore, zBottom, height),
        weakBody: tail.length > 0 ? extrudedGeometry(tail, zBottom, height) : null,
        layers: glow
          ? GLOW_LAYERS.map((layer, layerIndex) => {
              const z = zTop + 0.02 + layerIndex * 0.004;
              const halo = strokePath(ring, width * layer.grow, closed, 'butt');
              const tailHalo = tailOf(width * layer.grow);
              const strong =
                tailHalo.length > 0 ? differenceFaces(halo, tailHalo) : halo;
              return {
                geometry: shapesGeometry(strong, z),
                weak: tailHalo.length > 0 ? shapesGeometry(tailHalo, z) : null,
                opacity: layer.opacity,
              };
            })
          : [],
      };
    };

    // Runs carry the resolved tape: crossings are cut, colours are per run.
    return computeTapeRuns(source).runs.map((run) => {
      const remainder = runRemainder(
        run.points,
        run.closed,
        source.tape.cutPitch,
        run.seamOffset,
        2,
        source.tape.cutTolerance,
      );
      const tail = remainder && remainder.points.length >= 2 ? remainder.points : [];
      return strip(run.id, run.color, run.points, run.closed, tail);
    });
  }, [source, glow, mode, tape]);

  useEffect(
    () => () => {
      for (const strip of strips) {
        strip.body?.dispose();
        strip.weakBody?.dispose();
        for (const layer of strip.layers) {
          layer.geometry?.dispose();
          layer.weak?.dispose();
        }
      }
    },
    [strips],
  );

  if (!tape || mode !== '3d' || strips.length === 0) return null;

  return (
    <group>
      {strips.map((strip) => (
        <group key={strip.id}>
          {strip.layers.map((layer, index) =>
            layer.geometry ? (
              <mesh
                key={`halo-${index}`}
                geometry={layer.geometry}
                renderOrder={8 + index}
                raycast={() => null}
              >
                <meshBasicMaterial
                  color={strip.color}
                  transparent
                  opacity={layer.opacity}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                />
              </mesh>
            ) : null,
          )}
          {strip.layers.map((layer, index) =>
            layer.weak ? (
              <mesh
                key={`halo-weak-${index}`}
                geometry={layer.weak}
                renderOrder={8 + index}
                raycast={() => null}
              >
                <meshBasicMaterial
                  color={strip.color}
                  transparent
                  opacity={layer.opacity * 0.5}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                />
              </mesh>
            ) : null,
          )}
          {strip.body ? (
            <mesh geometry={strip.body} renderOrder={10} raycast={() => null}>
              <meshStandardMaterial
                color={strip.color}
                emissive={new THREE.Color(strip.color)}
                emissiveIntensity={glow ? 2.1 : 0.12}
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
                emissiveIntensity={glow ? 0.9 : 0.06}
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
