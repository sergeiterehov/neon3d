import { useEffect, useMemo, useRef } from 'react';
import { Line } from './FatLine';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import {
  clampIntoSeam,
  seamDetour,
  seamFraction,
  type CutCellPlan,
  type JointPlacement,
} from '../geometry/cuts';
import { shapesGeometry } from './faceGeometry';
import { pointerToWorld } from './helpers';
import type { Vec2 } from '../types/project';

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

interface JointHandleProps {
  cut: { id: string; a: Vec2; b: Vec2 };
  center: Vec2;
  z: number;
  color: string;
  /** Fractions of the cut the handle may move between (default: the whole cut). */
  range?: [number, number];
  onCommit: (position: number) => void;
}

/** Draggable marker that moves a fastening or a dovetail along the cut. */
function JointHandle({ cut, center, z, color, range = [0, 1], onCommit }: JointHandleProps) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as {
    enabled: boolean;
  } | null;
  const controlsRef = useRef(controls);
  useEffect(() => {
    controlsRef.current = controls;
  }, [controls]);
  const mesh = useRef<THREE.Mesh>(null);
  const setCutPreview = useUIStore((state) => state.setCutPreview);

  useFrame(() => {
    if (!mesh.current) return;
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1;
    mesh.current.scale.setScalar(9 / zoom);
  });

  const positionAt = (clientX: number, clientY: number): number | null => {
    const world = pointerToWorld(clientX, clientY, gl.domElement, camera, z);
    if (!world) return null;
    const dx = cut.b.x - cut.a.x;
    const dy = cut.b.y - cut.a.y;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq < 1e-6) return null;
    const t = ((world.x - cut.a.x) * dx + (world.y - cut.a.y) * dy) / lengthSq;
    if (!range) return Math.max(0.02, Math.min(0.98, t));
    return clampIntoSeam(range, t);
  };

  /** Pointer position as a 0..1 value inside `range`. */
  const valueAt = (t: number): number => seamFraction(range, t);

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const pointerId = event.nativeEvent.pointerId;
    try {
      gl.domElement.setPointerCapture(pointerId);
    } catch {
      // ignore
    }
    if (controlsRef.current) controlsRef.current.enabled = false;
    document.body.style.cursor = 'grabbing';
    const move = (ev: PointerEvent) => {
      const t = positionAt(ev.clientX, ev.clientY);
      if (t !== null) setCutPreview({ cutId: cut.id, position: t });
    };
    const finish = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      try {
        gl.domElement.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
      if (controlsRef.current) controlsRef.current.enabled = true;
      document.body.style.cursor = 'default';
      setCutPreview(null);
      const t = positionAt(ev.clientX, ev.clientY);
      if (t !== null) onCommit(range ? valueAt(t) : t);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
  };

  return (
    <mesh
      ref={mesh}
      position={[center.x, center.y, z]}
      onPointerDown={onPointerDown}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'grab';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'default';
      }}
    >
      <circleGeometry args={[1, 24]} />
      <meshBasicMaterial color={color} transparent opacity={0.4} depthTest={false} />
    </mesh>
  );
}

interface SeamHitProps {
  cutId: string;
  seam: number;
  center: Vec2;
  z: number;
  radius: number;
}

/** Invisible pick target that selects one plate seam of a cut. */
function SeamHit({ cutId, seam, center, z, radius }: SeamHitProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const camera = useThree((state) => state.camera);
  const setSelectedCut = useUIStore((state) => state.setSelectedCut);
  const setSelectedJoint = useUIStore((state) => state.setSelectedJoint);
  const setRightTab = useUIStore((state) => state.setRightTab);

  useFrame(() => {
    if (!mesh.current) return;
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1;
    mesh.current.scale.setScalar(Math.max(radius, 6 / zoom));
  });

  return (
    <mesh
      ref={mesh}
      position={[center.x, center.y, z]}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        setSelectedCut(cutId);
        setSelectedJoint(seam);
        setRightTab('cut');
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'default';
      }}
    >
      <circleGeometry args={[1, 16]} />
      <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
    </mesh>
  );
}

export function CutEditor() {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const selectedCutId = useUIStore((state) => state.selectedCutId);
  const preview = useUIStore((state) => state.cutPreview);
  const cuts = useProjectStore((state) => state.doc.cut.cuts);
  const selectedJoint = useUIStore((state) => state.selectedJoint);
  const showMarks = useProjectStore((state) => state.doc.view.layers.cutMarks);
  const setCutJoint = useProjectStore((state) => state.setCutJoint);
  const setCutSeam = useProjectStore((state) => state.setCutSeam);
  const plannedCut = usePlanStore((state) => state.plan?.cut ?? null);
  const plan = doc.cut.enabled ? plannedCut : null;

  if (mode !== '2d' || !plan || !showMarks) return null;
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
        const extent = plan.extents.find((item) => item.cutId === cut.id) ?? cut;
        const start = extent.a;
        const end = extent.b;
        // The seam runs along the line and detours around every dovetail, so a lock
        // reads as part of the cut instead of a separate shape.
        const lengthSq = Math.max(
          1e-6,
          (cut.b.x - cut.a.x) ** 2 + (cut.b.y - cut.a.y) ** 2,
        );
        const alongOf = (point: Vec2) =>
          ((point.x - cut.a.x) * (cut.b.x - cut.a.x) +
            (point.y - cut.a.y) * (cut.b.y - cut.a.y)) /
          lengthSq;
        const seamPoints: [number, number, number][] = [[start.x, start.y, z]];
        plan.dovetails
          .filter((item) => item.cutId === cut.id)
          .sort((left, right) => alongOf(left.center) - alongOf(right.center))
          .forEach((tab) => {
            // A tab is a trapezoid or a chamfered hexagon; the detour walks its far side
            // in reverse, so both shapes read as part of the cut.
            for (const point of seamDetour(tab.polygon)) {
              seamPoints.push([point.x, point.y, z]);
            }
          });
        seamPoints.push([end.x, end.y, z]);
        return (
          <group key={cut.id}>
            <Line
              points={seamPoints}
              color={selected ? '#2ee6c5' : '#ff4d4d'}
              lineWidth={selected ? 2.6 : 1.5}
              dashed
              dashSize={3}
              gapSize={2}
              depthTest={false}
              renderOrder={25}
            />
            {selected
              ? [start, end].map((point, index) => (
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
      {plan.joints.map((joint) => (
        <PlateMarker key={`${joint.cutId}-${joint.seam}`} joint={joint} z={z + 0.04} />
      ))}
      {[
        ...plan.dovetails.map((item) => ({ ...item, kind: 'tab' })),
        ...plan.joints.map((item) => ({ ...item, kind: 'plate' })),
      ].map((item) => (
        <SeamHit
          key={`seam-hit-${item.kind}-${item.cutId}-${item.seam}`}
          cutId={item.cutId}
          seam={item.seam}
          center={item.center}
          z={z + 0.26}
          radius={7}
        />
      ))}
      {(() => {
        const selected = cuts.find((cut) => cut.id === selectedCutId);
        if (!selected) return null;
        const seams = plan.seams.filter((seam) => seam.cutId === selected.id);
        const length = Math.hypot(selected.b.x - selected.a.x, selected.b.y - selected.a.y);
        const at = (fraction: number): Vec2 => ({
          x: selected.a.x + (selected.b.x - selected.a.x) * fraction,
          y: selected.a.y + (selected.b.y - selected.a.y) * fraction,
        });
        return (
          <>
            {seams.map((seam) => {
              const span = seam.end - seam.start;
              const settings = selected.seams?.[seam.index] ?? selected.seam;
              const plate = plan.joints.find(
                (joint) => joint.cutId === selected.id && joint.seam === seam.index,
              );
              const tab = plan.dovetails.find(
                (item) => item.cutId === selected.id && item.seam === seam.index,
              );
              const active = seam.index === selectedJoint;
              const plateFraction = plate
                ? ((plate.center.x - selected.a.x) * (selected.b.x - selected.a.x) +
                    (plate.center.y - selected.a.y) * (selected.b.y - selected.a.y)) /
                  Math.max(1e-6, length * length)
                : 0.5;
              const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
              // Where the seam settings ask the fastening to be.
              const requested = at(seam.start + span * clamp01(settings.position));
              // Where it actually ended up: the placed tab, the placed plate or the
              // requested spot when nothing could be placed.
              const placed = tab
                ? at(seam.start + span * clamp01(tab.position))
                : plate && span > 1e-6
                  ? at(seam.start + span * clamp01((plateFraction - seam.start) / span))
                  : requested;
              const point = placed;
              const shifted = Math.hypot(placed.x - requested.x, placed.y - requested.y) > 0.3;
              const color = tab ? '#7bd88f' : plate ? '#2ee6c5' : '#f0a13a';
              return (
                <group key={`seam-${selected.id}-${seam.index}`}>
                  {!active ? (
                    <>
                      <Line
                        points={circlePoints(point.x, point.y, 2.6, z + 0.24)}
                        color={color}
                        lineWidth={1.6}
                        depthTest={false}
                        renderOrder={28}
                      />
                      <SeamHit
                        cutId={selected.id}
                        seam={seam.index}
                        center={point}
                        z={z + 0.28}
                        radius={6}
                      />
                    </>
                  ) : null}
                  {active && plate ? (
                    <JointHandle
                      key={`handle-plate-${selected.id}-${seam.index}`}
                      cut={selected}
                      center={plate.center}
                      z={z + 0.3}
                      color="#2ee6c5"
                      onCommit={(position) =>
                        setCutJoint(selected.id, { position }, seam.index)
                      }
                    />
                  ) : null}
                  {active && shifted ? (
                    <>
                      <Line
                        points={[
                          [requested.x, requested.y, z + 0.22],
                          [placed.x, placed.y, z + 0.22],
                        ]}
                        color="#f0a13a"
                        lineWidth={1.2}
                        dashed
                        dashSize={1.5}
                        gapSize={1.2}
                        depthTest={false}
                        renderOrder={28}
                      />
                      <Line
                        points={circlePoints(placed.x, placed.y, 3.4, z + 0.24)}
                        color={color}
                        lineWidth={2}
                        depthTest={false}
                        renderOrder={28}
                      />
                    </>
                  ) : null}
                  {active ? (
                    <JointHandle
                      key={`handle-tab-${selected.id}-${seam.index}`}
                      cut={selected}
                      center={requested}
                      z={z + 0.3}
                      color={color}
                      range={[seam.start, seam.end]}
                      onCommit={(position) =>
                        setCutSeam(selected.id, { position }, seam.index)
                      }
                    />
                  ) : null}
                </group>
              );
            })}
          </>
        );
      })()}
    </group>
  );
}
