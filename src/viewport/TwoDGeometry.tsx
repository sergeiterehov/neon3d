import { useEffect, useMemo } from 'react';
import { Line } from './FatLine';
import { useComputedColorScheme } from '@mantine/core';
import * as THREE from 'three';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { usePlanStore } from '../store/planStore';
import { ringPolylines, ringSegments, ringsOf, shapesGeometry } from './faceGeometry';

interface TapeStripView {
  id: string;
  color: string;
  solidFill: THREE.BufferGeometry | null;
  solidLines: [number, number, number][];
  tailFill: THREE.BufferGeometry | null;
  tailLines: [number, number, number][][];
}

/** Flat preview of the base, the strip and its channel while editing in 2D. */
export function TwoDGeometry() {
  const mode = useUIStore((state) => state.mode);
  const view = useProjectStore((state) => state.doc.view);
  const showBase = view.layers.base;
  const showBaseContour = view.layers.baseContour;
  const showChannel = view.layers.channelContour;
  const overlayOpacity = view.overlayOpacity;
  const scheme = useComputedColorScheme('dark');

  const plan = usePlanStore((state) => state.plan);
  const baseFaces = useMemo(() => plan?.baseFaces ?? [], [plan]);

  const baseFill = useMemo(() => shapesGeometry(baseFaces, 0.03), [baseFaces]);
  const baseLines = useMemo(() => ringSegments(ringsOf(baseFaces), 0.07), [baseFaces]);

  // The worker already built the bands and their dashed tails, so the drag only has to
  // triangulate them: no planner and no clipper booleans on the UI thread.
  const strips = useMemo<TapeStripView[]>(() => {
    if (!plan) return [];
    return plan.runs.map((run) => ({
      id: run.id,
      color: run.color,
      solidFill: shapesGeometry(run.solidFaces, 0.05),
      solidLines: ringSegments(ringsOf(run.solidFaces), 0.08),
      tailFill: shapesGeometry(run.tailFaces, 0.045),
      // One polyline per ring keeps the dashes even around the tail.
      tailLines: ringPolylines(ringsOf(run.tailFaces), 0.09),
    }));
  }, [plan]);

  useEffect(
    () => () => {
      baseFill?.dispose();
      for (const strip of strips) {
        strip.solidFill?.dispose();
        strip.tailFill?.dispose();
      }
    },
    [baseFill, strips],
  );

  if (mode !== '2d') return null;
  const dark = scheme === 'dark';
  const solidOpacity = 0.3 * overlayOpacity;
  const tailOpacity = 0.12 * overlayOpacity;

  return (
    <group>
      {showBase && baseFill ? (
        <mesh geometry={baseFill} renderOrder={6}>
          <meshBasicMaterial
            color={dark ? '#4d637a' : '#8fa3b6'}
            transparent
            opacity={0.22 * overlayOpacity}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
      {showChannel
        ? strips.map((strip) => (
            <group key={strip.id}>
              {strip.solidFill ? (
                <mesh geometry={strip.solidFill} renderOrder={7}>
                  <meshBasicMaterial
                    color={strip.color}
                    transparent
                    opacity={solidOpacity}
                    depthWrite={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              ) : null}
              {strip.tailFill ? (
                <mesh geometry={strip.tailFill} renderOrder={7}>
                  <meshBasicMaterial
                    color={strip.color}
                    transparent
                    opacity={tailOpacity}
                    depthWrite={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              ) : null}
            </group>
          ))
        : null}
      {showBase && showBaseContour && baseLines.length > 0 ? (
        <Line
          points={baseLines}
          segments
          color={dark ? '#7ea8c9' : '#3f6a8a'}
          lineWidth={1.2}
          transparent
          opacity={overlayOpacity}
          depthTest={false}
          renderOrder={20}
        />
      ) : null}
      {showChannel
        ? strips.map((strip) => (
            <group key={`lines-${strip.id}`}>
              {strip.solidLines.length > 0 ? (
                <Line
                  points={strip.solidLines}
                  segments
                  color={strip.color}
                  lineWidth={1.4}
                  transparent
                  opacity={overlayOpacity}
                  depthTest={false}
                  renderOrder={21}
                />
              ) : null}
              {strip.tailLines.map((points, lineIndex) => (
                <Line
                  key={`tail-${lineIndex}`}
                  points={points}
                  color={strip.color}
                  lineWidth={1.2}
                  dashed
                  dashSize={1.6}
                  gapSize={1.4}
                  transparent
                  opacity={0.8 * overlayOpacity}
                  depthTest={false}
                  renderOrder={22}
                />
              ))}
            </group>
          ))
        : null}
    </group>
  );
}
