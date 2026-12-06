import { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import { useComputedColorScheme } from '@mantine/core';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { createBuildRequest } from '../geometry/request';
import { buildBaseFaces, buildChannelFaces, channelWidthFor } from '../geometry/baseArea';
import type { FacePoly } from '../geometry/clipper';
import type { Vec2 } from '../types/project';

type Point3 = [number, number, number];

function signedArea(points: Vec2[]): number {
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function oriented(points: Vec2[], clockwise: boolean): Vec2[] {
  const area = signedArea(points);
  return (area < 0) === clockwise ? points : [...points].reverse();
}

function ringsOf(faces: FacePoly[]): Vec2[][] {
  const rings: Vec2[][] = [];
  for (const face of faces) {
    if (face.outer.length >= 3) rings.push(face.outer);
    for (const hole of face.holes) if (hole.length >= 3) rings.push(hole);
  }
  return rings;
}

function ringSegments(rings: Vec2[][], z: number): Point3[] {
  const points: Point3[] = [];
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const a = ring[index];
      const b = ring[(index + 1) % ring.length];
      points.push([a.x, a.y, z], [b.x, b.y, z]);
    }
  }
  return points;
}

function shapesGeometry(faces: FacePoly[], z: number): THREE.BufferGeometry | null {
  if (!faces.length) return null;
  const shapes: THREE.Shape[] = [];
  for (const face of faces) {
    if (face.outer.length < 3) continue;
    const shape = new THREE.Shape(
      oriented(face.outer, false).map((point) => new THREE.Vector2(point.x, point.y)),
    );
    for (const hole of face.holes) {
      if (hole.length < 3) continue;
      shape.holes.push(
        new THREE.Path(
          oriented(hole, true).map((point) => new THREE.Vector2(point.x, point.y)),
        ),
      );
    }
    shapes.push(shape);
  }
  if (!shapes.length) return null;
  const geometry = new THREE.ShapeGeometry(shapes);
  geometry.translate(0, 0, z);
  return geometry;
}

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
    const channelFaces = buildChannelFaces(
      request.paths,
      channelWidthFor(doc.base, doc.tape),
    );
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
