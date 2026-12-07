import { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import { useComputedColorScheme } from '@mantine/core';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { createBuildRequest } from '../geometry/request';
import { buildBaseFaces, channelWidthFor } from '../geometry/baseArea';
import { bandsFromPaths, trimStripBands } from '../geometry/strips';
import { ringSegments, ringsOf, shapesGeometry } from './faceGeometry';

/** Flat preview of the base and channel used while editing in 2D. */
export function TwoDGeometry() {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const showBase = useUIStore((state) => state.show.base);
  const showBaseContour = useUIStore((state) => state.show.baseContour);
  const showChannel = useUIStore((state) => state.show.channelContour);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);
  const scheme = useComputedColorScheme('dark');

  const data = useMemo(() => {
    const request = createBuildRequest(doc, 0.12);
    const baseFaces = buildBaseFaces(request);
    const bands = bandsFromPaths(
      request.paths.filter((path) => path.kind !== 'construction'),
      channelWidthFor(doc.base, doc.tape),
    );
    const channelFaces = doc.stripAutoSplit
      ? trimStripBands(bands)
      : bands.flatMap((band) => band.faces);
    return { baseFaces, channelFaces };
  }, [doc]);

  const baseFill = useMemo(() => shapesGeometry(data.baseFaces, 0.03), [data.baseFaces]);
  const channelFill = useMemo(
    () => shapesGeometry(data.channelFaces, 0.05),
    [data.channelFaces],
  );
  const baseLines = useMemo(
    () => ringSegments(ringsOf(data.baseFaces), 0.07),
    [data.baseFaces],
  );
  const channelLines = useMemo(
    () => ringSegments(ringsOf(data.channelFaces), 0.08),
    [data.channelFaces],
  );

  useEffect(
    () => () => {
      baseFill?.dispose();
      channelFill?.dispose();
    },
    [baseFill, channelFill],
  );

  if (mode !== '2d') return null;
  const dark = scheme === 'dark';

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
      {showChannel && channelFill ? (
        <mesh geometry={channelFill} renderOrder={7}>
          <meshBasicMaterial
            color="#f6a623"
            transparent
            opacity={0.34 * overlayOpacity}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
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
      {showChannel && channelLines.length > 0 ? (
        <Line
          points={channelLines}
          segments
          color="#f6a623"
          lineWidth={1.4}
          transparent
          opacity={overlayOpacity}
          depthTest={false}
          renderOrder={21}
        />
      ) : null}
    </group>
  );
}
