import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { flattenSubpath, nearestOnSubpath } from '../path/segments';
import { makeId } from '../lib/id';
import { anchorForNode, pointerToWorld, snapPoint } from './helpers';

type DragState =
  | { kind: 'node'; subpathId: string; index: number }
  | { kind: 'handle'; subpathId: string; index: number; which: 'in' | 'out' }
  | { kind: 'pen-new'; subpathId: string; index: number; moved: boolean };

interface NodeDotProps {
  position: [number, number, number];
  color: string;
  size?: number;
  selected?: boolean;
  hollow?: boolean;
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
}

function NodeDot({ position, color, size = 7, selected, hollow, onPointerDown }: NodeDotProps) {
  const ref = useRef<THREE.Mesh>(null);
  const camera = useThree((state) => state.camera);
  useFrame(() => {
    if (!ref.current) return;
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1;
    ref.current.scale.setScalar(size / zoom);
  });
  return (
    <mesh
      ref={ref}
      position={position}
      onPointerDown={onPointerDown}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'default';
      }}
    >
      <circleGeometry args={[1, 22]} />
      <meshBasicMaterial
        color={color}
        depthTest={false}
        transparent
        opacity={hollow ? 0.6 : selected ? 1 : 0.92}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function PathEditor() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const selection = useProjectStore((state) => state.selection);
  const activeId = useProjectStore((state) => state.activeSubpathId);
  const tool = useUIStore((state) => state.tool);
  const showPath = useUIStore((state) => state.show.path);
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as { enabled: boolean } | null;

  const zPlane = doc.base.thickness + 0.4;
  const zLine = doc.base.thickness + 0.24;
  const zNode = doc.base.thickness + 0.5;
  const zHandle = doc.base.thickness + 0.58;

  const dragRef = useRef<DragState | null>(null);
  const cursorRef = useRef('');
  const cameraRef = useRef(camera);
  const glRef = useRef(gl);
  const controlsRef = useRef(controls);
  const zRef = useRef(zPlane);

  useEffect(() => {
    cameraRef.current = camera;
    glRef.current = gl;
    controlsRef.current = controls;
    zRef.current = zPlane;
  }, [camera, gl, controls, zPlane]);

  const activeSubpath = doc.subpaths.find((subpath) => subpath.id === activeId) ?? doc.subpaths[0];

  const paths = useMemo(
    () =>
      doc.subpaths.map((subpath) => {
        const flat = flattenSubpath(subpath, 0.04);
        const points: [number, number, number][] = flat.points.map((p) => [p.x, p.y, zLine]);
        if (subpath.closed && points.length > 1) points.push(points[0]);
        return { id: subpath.id, points };
      }),
    [doc.subpaths, zLine],
  );

  const getWorld = (clientX: number, clientY: number) =>
    pointerToWorld(clientX, clientY, glRef.current.domElement, cameraRef.current, zRef.current);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const world = getWorld(event.clientX, event.clientY);
      if (!world) return;
      const project = useProjectStore.getState();
      const ui = useUIStore.getState();
      const current = project.doc;
      const subpath = current.subpaths.find((sp) => sp.id === drag.subpathId);
      if (!subpath) return;
      if (drag.kind === 'handle') {
        project.setNodeHandle(drag.subpathId, drag.index, drag.which, world.x, world.y);
        return;
      }
      const node = subpath.nodes[drag.index];
      if (!node) return;
      const snapped = snapPoint(world, {
        gridStep: current.workArea.gridStep,
        snapGrid: ui.snapGrid,
        snapAngle: ui.snapAngle,
        shift: event.shiftKey,
        anchor: anchorForNode(subpath.nodes, drag.index, subpath.closed),
      });
      if (drag.kind === 'pen-new') {
        const distance = Math.hypot(snapped.x - node.x, snapped.y - node.y);
        if (distance > 1.2 || drag.moved) {
          drag.moved = true;
          project.mutate((draft) => {
            const target = draft.subpaths.find((sp) => sp.id === drag.subpathId);
            const targetNode = target?.nodes[drag.index];
            if (!target || !targetNode) return;
            const dx = snapped.x - targetNode.x;
            const dy = snapped.y - targetNode.y;
            targetNode.out = { x: targetNode.x + dx, y: targetNode.y + dy };
            targetNode.in = { x: targetNode.x - dx, y: targetNode.y - dy };
            targetNode.smooth = true;
          });
        }
        return;
      }
      project.setNodePosition(drag.subpathId, drag.index, snapped.x, snapped.y, false);
    };

    const onUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (controlsRef.current) controlsRef.current.enabled = true;
      try {
        glRef.current.domElement.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      if (!drag || drag.kind !== 'node') return;
      const ui = useUIStore.getState();
      if (!ui.magnet) return;
      const project = useProjectStore.getState();
      const current = project.doc;
      const fitted = project.applyMagnet(
        drag.subpathId,
        drag.index,
        current.tape.cutPitch,
        current.tape.snapTolerance,
      );
      if (fitted) notifications.show({ message: t('strip.fitted'), color: 'teal' });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [t]);

  const beginDrag = (event: ThreeEvent<PointerEvent>, state: DragState) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    useProjectStore.getState().beginHistory();
    dragRef.current = state;
    if (controlsRef.current) controlsRef.current.enabled = false;
    try {
      glRef.current.domElement.setPointerCapture(event.nativeEvent.pointerId);
    } catch {
      // ignore
    }
  };

  const onNodeDown = (event: ThreeEvent<PointerEvent>, subpathId: string, index: number) => {
    if (event.button !== 0) return;
    useProjectStore.getState().selectNode(subpathId, index);
    beginDrag(event, { kind: 'node', subpathId, index });
  };

  const onHandleDown = (
    event: ThreeEvent<PointerEvent>,
    subpathId: string,
    index: number,
    which: 'in' | 'out',
  ) => {
    if (event.button !== 0) return;
    beginDrag(event, { kind: 'handle', subpathId, index, which });
  };

  const onPlaneMove = (event: ThreeEvent<PointerEvent>) => {
    if (dragRef.current) return;
    const world = getWorld(event.nativeEvent.clientX, event.nativeEvent.clientY);
    if (!world) return;
    const key = `${world.x.toFixed(2)}:${world.y.toFixed(2)}`;
    if (key === cursorRef.current) return;
    cursorRef.current = key;
    useUIStore.getState().setCursor({ x: world.x, y: world.y });
  };

  const onPlaneDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    const ui = useUIStore.getState();
    const project = useProjectStore.getState();
    if (ui.tool === 'select') {
      project.clearSelection();
      return;
    }
    if (ui.tool !== 'pen') return;
    event.stopPropagation();
    const world = getWorld(event.nativeEvent.clientX, event.nativeEvent.clientY);
    if (!world) return;
    const current = project.doc;
    const snapped = snapPoint(world, {
      gridStep: current.workArea.gridStep,
      snapGrid: ui.snapGrid,
      snapAngle: false,
      shift: false,
    });
    const subpath = current.subpaths.find((sp) => sp.id === project.activeSubpathId);
    if (!subpath || subpath.closed) {
      const id = makeId('path');
      project.beginHistory();
      project.mutate((draft) => {
        draft.subpaths.push({ id, nodes: [{ x: snapped.x, y: snapped.y }], closed: false, seamOffset: 0 });
      });
      project.setActiveSubpath(id);
      project.selectNode(id, 0);
      dragRef.current = { kind: 'pen-new', subpathId: id, index: 0, moved: false };
      if (controlsRef.current) controlsRef.current.enabled = false;
      return;
    }
    if (subpath.nodes.length >= 2) {
      const first = subpath.nodes[0];
      const tolerance = 11 / Math.max((cameraRef.current as THREE.OrthographicCamera).zoom, 0.001);
      if (Math.hypot(snapped.x - first.x, snapped.y - first.y) <= tolerance) {
        project.toggleClosed(subpath.id);
        const updated = useProjectStore
          .getState()
          .doc.subpaths.find((sp) => sp.id === subpath.id);
        if (updated && ui.magnet) {
          project.applyMagnet(
            subpath.id,
            updated.nodes.length - 1,
            current.tape.cutPitch,
            current.tape.snapTolerance,
          );
        }
        ui.setTool('select');
        return;
      }
    }
    project.beginHistory();
    const index = subpath.nodes.length;
    project.mutate((draft) => {
      const target = draft.subpaths.find((sp) => sp.id === subpath.id);
      if (target) target.nodes.push({ x: snapped.x, y: snapped.y });
    });
    project.selectNode(subpath.id, index);
    dragRef.current = { kind: 'pen-new', subpathId: subpath.id, index, moved: false };
    if (controlsRef.current) controlsRef.current.enabled = false;
  };

  const onPlaneDoubleClick = (event: ThreeEvent<MouseEvent>) => {
    const ui = useUIStore.getState();
    if (ui.tool !== 'select') return;
    const project = useProjectStore.getState();
    const subpath = project.doc.subpaths.find((sp) => sp.id === project.activeSubpathId);
    if (!subpath) return;
    const world = getWorld(event.nativeEvent.clientX, event.nativeEvent.clientY);
    if (!world) return;
    const nearest = nearestOnSubpath(subpath, world);
    if (!nearest) return;
    const tolerance = 10 / Math.max((cameraRef.current as THREE.OrthographicCamera).zoom, 0.001);
    if (nearest.distance > tolerance) return;
    event.stopPropagation();
    project.insertNodeAt(subpath.id, nearest.point.x, nearest.point.y);
  };

  const selectedNode =
    selection && activeSubpath?.id === selection.subpathId
      ? activeSubpath.nodes[selection.nodeIndex]
      : null;

  return (
    <group>
      <mesh
        position={[0, 0, zPlane]}
        onPointerDown={onPlaneDown}
        onPointerMove={onPlaneMove}
        onPointerLeave={() => useUIStore.getState().setCursor(null)}
        onDoubleClick={onPlaneDoubleClick}
      >
        <planeGeometry args={[30000, 30000]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>

      {showPath
        ? paths.map(({ id, points }) => {
            if (points.length < 2) return null;
            const active = id === activeId;
            return (
              <Line
                key={id}
                points={points}
                color={active ? '#2ee6c5' : '#93a4b8'}
                lineWidth={active ? 2.4 : 1.4}
                transparent
                opacity={active ? 1 : 0.7}
                depthTest={false}
                renderOrder={25}
              />
            );
          })
        : null}

      {showPath && activeSubpath
        ? activeSubpath.nodes.map((node, index) => {
            const selected =
              selection?.subpathId === activeSubpath.id && selection.nodeIndex === index;
            const isFirst = index === 0;
            return (
              <NodeDot
                key={`${activeSubpath.id}-node-${index}`}
                position={[node.x, node.y, zNode]}
                color={selected ? '#2ee6c5' : isFirst && tool === 'pen' ? '#f6c445' : '#d8e2ec'}
                selected={selected}
                hollow={!selected && !(isFirst && tool === 'pen')}
                onPointerDown={(event) => onNodeDown(event, activeSubpath.id, index)}
              />
            );
          })
        : null}

      {selectedNode && selection ? (
        <>
          {selectedNode.in ? (
            <>
              <Line
                points={[
                  [selectedNode.x, selectedNode.y, zHandle],
                  [selectedNode.in.x, selectedNode.in.y, zHandle],
                ]}
                color="#f6a623"
                lineWidth={1}
                depthTest={false}
                renderOrder={26}
              />
              <NodeDot
                position={[selectedNode.in.x, selectedNode.in.y, zHandle]}
                color="#f6a623"
                size={5.5}
                onPointerDown={(event) =>
                  onHandleDown(event, selection.subpathId, selection.nodeIndex, 'in')
                }
              />
            </>
          ) : null}
          {selectedNode.out ? (
            <>
              <Line
                points={[
                  [selectedNode.x, selectedNode.y, zHandle],
                  [selectedNode.out.x, selectedNode.out.y, zHandle],
                ]}
                color="#5b8def"
                lineWidth={1}
                depthTest={false}
                renderOrder={26}
              />
              <NodeDot
                position={[selectedNode.out.x, selectedNode.out.y, zHandle]}
                color="#5b8def"
                size={5.5}
                onPointerDown={(event) =>
                  onHandleDown(event, selection.subpathId, selection.nodeIndex, 'out')
                }
              />
            </>
          ) : null}
        </>
      ) : null}
    </group>
  );
}
