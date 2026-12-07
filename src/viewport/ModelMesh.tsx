import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { MeshData } from '../types/project';
import type { DisplayMode } from '../store/uiStore';

interface ModelMeshProps {
  data?: MeshData;
  color: string;
  edgeColor: string;
  display: DisplayMode;
  offsetZ?: number;
  showEdges: boolean;
  opacity?: number;
  highlight?: boolean;
  /** Replace the selection tint (e.g. red for a piece that does not fit). */
  highlightColor?: string;
  highlightIntensity?: number;
}

export function ModelMesh({
  data,
  color,
  edgeColor,
  display,
  offsetZ = 0,
  showEdges,
  opacity = 1,
  highlight = false,
  highlightColor = '#2ee6c5',
  highlightIntensity = 0.35,
}: ModelMeshProps) {
  const geometry = useMemo(() => {
    if (!data) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    if (data.normals.length === data.positions.length) {
      geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    }
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    if (data.normals.length !== data.positions.length) geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }, [data]);

  const edges = useMemo(() => {
    if (!data?.edges || data.edges.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.edges, 3));
    geo.computeBoundingSphere();
    return geo;
  }, [data]);

  useEffect(
    () => () => {
      geometry?.dispose();
      edges?.dispose();
    },
    [geometry, edges],
  );

  if (!data || !geometry || display === 'hidden') return null;
  const ghost = display === 'ghost';
  const alpha = ghost ? 0.22 * opacity : opacity;

  return (
    <group position={[0, 0, offsetZ]}>
      <mesh geometry={geometry} renderOrder={ghost ? 4 : 2}>
        <meshStandardMaterial
          color={color}
          emissive={highlight ? highlightColor : '#000000'}
          emissiveIntensity={highlight ? highlightIntensity : 0}
          metalness={0.12}
          roughness={0.62}
          side={THREE.DoubleSide}
          transparent={ghost || alpha < 1}
          opacity={alpha}
          depthWrite={!ghost && alpha >= 1}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>
      {showEdges && edges ? (
        <lineSegments geometry={edges} renderOrder={ghost ? 5 : 3}>
          <lineBasicMaterial
            color={highlight ? highlightColor : edgeColor}
            transparent
            opacity={(highlight ? 0.9 : ghost ? 0.8 : 0.45) * opacity}
            depthTest={!ghost}
          />
        </lineSegments>
      ) : null}
    </group>
  );
}
