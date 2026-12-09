import { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import { useComputedColorScheme } from '@mantine/core';
import * as THREE from 'three';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { useProjectStore } from '../store/projectStore';
import { channelWidthFor } from '../geometry/baseArea';
import { differenceFaces, strokePath } from '../geometry/clipper';
import { bandsFromSubpaths, trimBandsPerPath } from '../geometry/strips';
import { effectivePathColor } from '../path/colors';
import { stripRemainder } from '../path/remainder';
import { flattenSubpath } from '../path/segments';
import { isOutlinePath } from '../path/route';
import { computeOutlineRuns } from '../geometry/runs';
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
  const showBase = useUIStore((state) => state.show.base);
  const showBaseContour = useUIStore((state) => state.show.baseContour);
  const showChannel = useUIStore((state) => state.show.channelContour);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);
  const scheme = useComputedColorScheme('dark');
  const doc = useProjectStore((state) => state.doc);

  const plan = usePlanStore((state) => state.plan);
  const baseFaces = useMemo(() => plan?.baseFaces ?? [], [plan]);

  const baseFill = useMemo(() => shapesGeometry(baseFaces, 0.03), [baseFaces]);
  const baseLines = useMemo(() => ringSegments(ringsOf(baseFaces), 0.07), [baseFaces]);

  // Each strip keeps its own tape colour, so the 2D fill matches the glow in 3D.
  const strips = useMemo<TapeStripView[]>(() => {
    const width = channelWidthFor(doc.base, doc.tape);
    const runs = computeOutlineRuns(doc);
    const list = doc.subpaths
      .map((subpath, index) => ({ subpath, index }))
      .filter(({ subpath }) => subpath.kind !== 'construction' && !isOutlinePath(doc, subpath));
    const bands = bandsFromSubpaths(
      list.map(({ subpath }) => subpath),
      width,
    );
    const trimmed = doc.stripAutoSplit ? trimBandsPerPath(bands) : null;
    const centre = list.map(({ subpath, index }, order) => {
        const flat = flattenSubpath(subpath, 0.2);
        const band = trimmed
          ? trimmed[order] ?? []
          : flat.points.length >= 2
            ? strokePath(flat.points, width, subpath.closed, 'butt')
            : [];
        const remainder = stripRemainder(
          subpath,
          doc.tape.cutPitch,
          subpath.seamOffset,
          2,
          doc.tape.cutTolerance,
        );
        const tail =
          remainder && remainder.points.length >= 2
            ? strokePath(remainder.points, width, false, 'butt')
            : [];
        const solid = tail.length > 0 ? differenceFaces(band, tail) : band;
        return {
          id: subpath.id,
          color: effectivePathColor(doc, subpath, index),
          solidFill: shapesGeometry(solid, 0.05),
          solidLines: ringSegments(ringsOf(solid), 0.08),
          tailFill: shapesGeometry(tail, 0.045),
          // One polyline per ring keeps the dashes even around the tail.
          tailLines: ringPolylines(ringsOf(tail), 0.09),
        };
    });
    // Outline runs are already resolved into coloured segments: no pitch tail.
    const outline = runs.runs.map((run) => {
      const band = strokePath(run.points, width, run.closed, 'butt');
      return {
        id: run.id,
        color: run.color,
        solidFill: shapesGeometry(band, 0.05),
        solidLines: ringSegments(ringsOf(band), 0.08),
        tailFill: null,
        tailLines: [],
      };
    });
    return [...centre, ...outline];
  }, [doc]);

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
