import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import type { CutCellPlan, JointPlacement } from '../geometry/cuts';
import { shapesGeometry } from './faceGeometry';

function CellFill({ cell, z, color }: { cell: CutCellPlan; z: number; color: string }) {
  const geometry = useMemo(
    () => shapesGeometry([{ outer: cell.polygon, holes: [] }], z),
    [cell, z],
  );
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} renderOrder={1}>
      <meshBasicMaterial
        color={color}
        transparent
        opacity={0.055}
        depthWrite={false}
        depthTest={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function circlePoints(x: number, y: number, radius: number, z: number): [number, number, number][] {
  const points: [number, number, number][] = [];
  const segments = 16;
  for (let index = 0; index <= segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    points.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z]);
  }
  return points;
}

function PlateMarker({ joint, z }: { joint: JointPlacement; z: number }) {
  const cos = Math.cos(joint.angle);
  const sin = Math.sin(joint.angle);
  const corners: [number, number, number][] = [
    [-joint.length / 2, -joint.width / 2],
    [joint.length / 2, -joint.width / 2],
    [joint.length / 2, joint.width / 2],
    [-joint.length / 2, joint.width / 2],
  ].map(([u, v]) => [
    joint.center.x + cos * u - sin * v,
    joint.center.y + sin * u + cos * v,
    z,
  ]);
  corners.push(corners[0]);
  const radius =
    joint.mode === 'pins'
      ? Math.max(1, joint.settings.pinDiameter / 2)
      : Math.max(1, joint.settings.screwPilot / 2);
  return (
    <>
      <Line points={corners} color="#e0b35f" lineWidth={1.4} depthTest={false} renderOrder={26} />
      {joint.points.map((point, index) => (
        <Line
          key={`${joint.cutId}-pin-${index}`}
          points={circlePoints(point.x, point.y, radius + 0.5, z)}
          color="#e0b35f"
          lineWidth={1.1}
          depthTest={false}
          renderOrder={27}
        />
      ))}
    </>
  );
}

export function CutEditor() {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const preview = useUIStore((state) => state.cutPreview);
  const cuts = useProjectStore((state) => state.doc.cut.cuts);
  const plannedCut = usePlanStore((state) => state.plan?.cut ?? null);
  const plan = doc.cut.enabled ? plannedCut : null;

  if (mode !== '2d' || !plan) return null;
  const z = doc.base.thickness + 0.3;

  return (
    <group>
      {plan.cells.map((cell, index) => (
        <CellFill
          key={cell.id}
          cell={cell}
          z={z - 0.12}
          color={index % 2 === 0 ? '#5b8def' : '#59c3a8'}
        />
      ))}
      {doc.cut.cuts.map((cut) => {
        const selected = cut.id === selectedCutId;
        return (
          <group key={cut.id}>
            <Line
              points={[
                [cut.a.x, cut.a.y, z],
                [cut.b.x, cut.b.y, z],
              ]}
              color={selected ? '#2ee6c5' : '#ff4d4d'}
              lineWidth={selected ? 2.6 : 1.5}
              dashed
              dashSize={3}
              gapSize={2}
              depthTest={false}
              renderOrder={25}
            />
            {selected
              ? [cut.a, cut.b].map((point, index) => (
                  <Line
                    key={`${cut.id}-end-${index}`}
                    points={circlePoints(point.x, point.y, 3.4, z + 0.03)}
                    color="#2ee6c5"
                    lineWidth={2.2}
                    depthTest={false}
                    renderOrder={29}
                  />
                ))
              : null}
          </group>
        );
      })}
      {preview ? (
        (() => {
          const cut = cuts.find((item) => item.id === preview.cutId);
          if (!cut) return null;
          const x = cut.a.x + (cut.b.x - cut.a.x) * preview.position;
          const y = cut.a.y + (cut.b.y - cut.a.y) * preview.position;
          return (
            <Line
              key="cut-preview"
              points={circlePoints(x, y, 5, z + 0.05)}
              color="#ffffff"
              lineWidth={2}
              depthTest={false}
              renderOrder={30}
            />
          );
        })()
      ) : null}
      {plan.frameCuts.map((segment, index) => (
        <Line
          key={`frame-cut-${index}`}
          points={[
            [segment.a.x, segment.a.y, z],
            [segment.b.x, segment.b.y, z],
          ]}
          color={segment.bridge ? '#f0913a' : '#c9a35b'}
          lineWidth={segment.bridge ? 2.2 : 1.2}
          dashed
          dashSize={2}
          gapSize={1.5}
          depthTest={false}
          renderOrder={24}
        />
      ))}
      {plan.dovetails.map((dovetail) => (
        <Line
          key={`dovetail-${dovetail.cutId}`}
          points={[
            ...dovetail.polygon.map(
              (point): [number, number, number] => [point.x, point.y, z + 0.02],
            ),
            [dovetail.polygon[0].x, dovetail.polygon[0].y, z + 0.02],
          ]}
          color="#7bd88f"
          lineWidth={1.4}
          depthTest={false}
          renderOrder={26}
        />
      ))}
      {plan.joints.map((joint) => (
        <PlateMarker key={joint.cutId} joint={joint} z={z + 0.04} />
      ))}
    </group>
  );
}
