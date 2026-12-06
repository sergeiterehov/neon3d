import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { flattenSubpath, nearestOnSubpath } from '../path/segments';
import { translateSubpath } from '../path/edit';
import { arcThroughPoints } from '../path/arc';
import { descendantGroupIds, effectivePathIds } from '../path/groups';
import { makeId } from '../lib/id';
import type { Subpath, Vec2 } from '../types/project';
import { anchorForNode, pointerToWorld, snapPoint } from './helpers';

type DragState =
  | { kind: 'node'; subpathId: string; index: number }
  | { kind: 'handle'; subpathId: string; index: number; which: 'in' | 'out' }
  | { kind: 'pen-new'; subpathId: string; index: number; moved: boolean }
  | {
      kind: 'move';
      start: Vec2;
      originals: Subpath[];
      ids: string[];
      started: boolean;
    };

interface NodeDotProps {
  position: [number, number, number];
  color: string;
  size?: number;
  selected?: boolean;
  hollow?: boolean;
  opacity?: number;
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
}

function NodeDot({
  position,
  color,
  size = 7,
  selected,
  hollow,
  opacity = 1,
  onPointerDown,
}: NodeDotProps) {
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
        opacity={(hollow ? 0.6 : selected ? 1 : 0.92) * opacity}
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
  const selectedPathIds = useProjectStore((state) => state.selectedPathIds);
  const selectedGroupIds = useProjectStore((state) => state.selectedGroupIds);
  const tool = useUIStore((state) => state.tool);
  const mode = useUIStore((state) => state.mode);
  const showPath = useUIStore((state) => state.show.path);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as { enabled: boolean } | null;

  const arc = useUIStore((state) => state.arc);
  const setArc = useUIStore((state) => state.setArc);
  const { start: arcStart, end: arcEnd, cursor: arcCursor, appendId: arcAppendId } = arc;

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
  const selectedSet = useMemo(
    () => new Set(effectivePathIds(doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds)),
    [doc.groups, doc.subpaths, selectedGroupIds, selectedPathIds],
  );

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

  const arcPreview = useMemo(() => {
    if (!arcStart || !arcEnd || !arcCursor) return null;
    const { nodes } = arcThroughPoints(arcStart, arcEnd, arcCursor);
    const preview: Subpath = { id: 'arc-preview', nodes, closed: false, seamOffset: 0 };
    const flat = flattenSubpath(preview, 0.15);
    if (flat.points.length < 2) return null;
    return flat.points.map((p) => [p.x, p.y, zLine] as [number, number, number]);
  }, [arcStart, arcEnd, arcCursor, zLine]);

  const getWorld = (clientX: number, clientY: number) =>
    pointerToWorld(clientX, clientY, glRef.current.domElement, cameraRef.current, zRef.current);

  const zoomLevel = () => Math.max((cameraRef.current as THREE.OrthographicCamera).zoom || 1, 1e-6);

  const pickPath = (world: Vec2, tolerancePx = 11): string | null => {
    const subpaths = useProjectStore.getState().doc.subpaths;
    const limit = tolerancePx / zoomLevel();
    let best: { id: string; distance: number } | null = null;
    for (const subpath of subpaths) {
      const nearest = nearestOnSubpath(subpath, world);
      if (!nearest || nearest.distance > limit) continue;
      if (!best || nearest.distance < best.distance) best = { id: subpath.id, distance: nearest.distance };
    }
    return best?.id ?? null;
  };

  const startMove = (world: Vec2, pointerId: number) => {
    const project = useProjectStore.getState();
    const ids = effectivePathIds(
      project.doc.groups,
      project.doc.subpaths,
      project.selectedGroupIds,
      project.selectedPathIds,
    );
    const originals = project.doc.subpaths.filter((subpath) => ids.includes(subpath.id));
    if (!originals.length) return;
    dragRef.current = { kind: 'move', start: world, originals, ids, started: false };
    if (controlsRef.current) controlsRef.current.enabled = false;
    try {
      glRef.current.domElement.setPointerCapture(pointerId);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const world = getWorld(event.clientX, event.clientY);
      if (!world) return;
      const project = useProjectStore.getState();
      const ui = useUIStore.getState();
      if (drag.kind === 'move') {
        let dx = world.x - drag.start.x;
        let dy = world.y - drag.start.y;
        if (event.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const step = project.doc.workArea.gridStep;
        if (ui.snapGrid && step > 0) {
          dx = Math.round(dx / step) * step;
          dy = Math.round(dy / step) * step;
        }
        if (!drag.started) {
          if (Math.hypot(dx, dy) < 0.5) return;
          drag.started = true;
          project.beginHistory();
        }
        project.mutate((draft) => {
          for (const original of drag.originals) {
            const index = draft.subpaths.findIndex((subpath) => subpath.id === original.id);
            if (index >= 0) draft.subpaths[index] = translateSubpath(original, dx, dy);
          }
        });
        return;
      }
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
            const ddx = snapped.x - targetNode.x;
            const ddy = snapped.y - targetNode.y;
            targetNode.out = { x: targetNode.x + ddx, y: targetNode.y + ddy };
            targetNode.in = { x: targetNode.x - ddx, y: targetNode.y - ddy };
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
    const world = getWorld(event.nativeEvent.clientX, event.nativeEvent.clientY);
    if (!world) return;
    const key = `${world.x.toFixed(2)}:${world.y.toFixed(2)}`;
    if (key !== cursorRef.current) {
      cursorRef.current = key;
      useUIStore.getState().setCursor({ x: world.x, y: world.y });
    }
    if (tool === 'arc' && arcStart && arcEnd) {
      setArc({ cursor: world });
    }
  };

  const arcClick = (world: Vec2) => {
    const project = useProjectStore.getState();
    const current = project.doc;
    const snapped = snapPoint(world, {
      gridStep: current.workArea.gridStep,
      snapGrid: useUIStore.getState().snapGrid,
      snapAngle: false,
      shift: false,
    });
    if (!arcStart) {
      const active = current.subpaths.find(
        (subpath) => subpath.id === project.activeSubpathId && !subpath.closed,
      );
      const last = active?.nodes[active.nodes.length - 1];
      if (active && last) {
        const limit = 12 / zoomLevel();
        if (Math.hypot(snapped.x - last.x, snapped.y - last.y) <= limit) {
          setArc({ start: { x: last.x, y: last.y }, appendId: active.id });
          return;
        }
      }
      setArc({ start: snapped, appendId: null });
      return;
    }
    if (!arcEnd) {
      if (Math.hypot(snapped.x - arcStart.x, snapped.y - arcStart.y) < 1e-6) return;
      setArc({ end: snapped, cursor: snapped });
      return;
    }
    const { nodes } = arcThroughPoints(arcStart, arcEnd, snapped);
    if (nodes.length < 2) return;
    const append =
      arcAppendId != null
        ? current.subpaths.find(
            (subpath) => subpath.id === arcAppendId && !subpath.closed && subpath.nodes.length > 0,
          )
        : undefined;
    const last = append?.nodes[append.nodes.length - 1];
    const connects =
      !!append && !!last && Math.hypot(last.x - nodes[0].x, last.y - nodes[0].y) < 1e-3;
    let pathId = append?.id ?? null;
    project.beginHistory();
    if (append && connects) {
      project.mutate((draft) => {
        const target = draft.subpaths.find((subpath) => subpath.id === append.id);
        if (!target) return;
        const lastNode = target.nodes[target.nodes.length - 1];
        target.nodes[target.nodes.length - 1] = { ...lastNode, out: nodes[0].out };
        target.nodes.push(...nodes.slice(1).map((node) => ({ ...node })));
      });
    } else {
      pathId = makeId('path');
      project.mutate((draft) => {
        draft.subpaths.push({ id: pathId as string, nodes, closed: false, seamOffset: 0 });
      });
      project.setActiveSubpath(pathId);
    }
    if (pathId) {
      const updated = useProjectStore.getState().doc.subpaths.find((subpath) => subpath.id === pathId);
      if (updated) project.selectNode(pathId, updated.nodes.length - 1);
    }
    setArc({ start: { ...arcEnd }, appendId: pathId, end: null, cursor: null });
  };

  const onPlaneDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    const ui = useUIStore.getState();
    const project = useProjectStore.getState();
    const world = getWorld(event.nativeEvent.clientX, event.nativeEvent.clientY);
    if (!world) return;
    if (ui.tool === 'arc') {
      event.stopPropagation();
      arcClick(world);
      return;
    }
    if (ui.tool === 'select') {
      const hit = pickPath(world);
      if (!hit) {
        project.clearSelection();
        return;
      }
      const hitGroup = project.doc.subpaths.find((subpath) => subpath.id === hit)?.groupId;
      const insideSelectedGroup =
        !!hitGroup &&
        project.selectedGroupIds.some((groupId) =>
          descendantGroupIds(project.doc.groups, groupId).has(hitGroup),
        );
      if (event.shiftKey) {
        project.selectPath(hit, true);
      } else if (!insideSelectedGroup && !project.selectedPathIds.includes(hit)) {
        project.selectPath(hit);
      }
      startMove(world, event.nativeEvent.pointerId);
      return;
    }
    if (ui.tool !== 'pen') return;
    event.stopPropagation();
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
      const tolerance = 11 / zoomLevel();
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
    const tolerance = 10 / zoomLevel();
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
            const selected = active || selectedSet.has(id);
            const dimmed = mode === '2d' && selectedSet.size > 0 && !selected;
            return (
              <Line
                key={id}
                points={points}
                color={selected ? '#2ee6c5' : '#93a4b8'}
                lineWidth={selected ? 2.4 : 1.4}
                transparent
                opacity={(dimmed ? 0.45 : selected ? 1 : 0.7) * overlayOpacity}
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
                opacity={overlayOpacity}
                onPointerDown={(event) => onNodeDown(event, activeSubpath.id, index)}
              />
            );
          })
        : null}

      {arcPreview ? (
        <Line
          points={arcPreview}
          color="#f6c445"
          lineWidth={1.6}
          dashed
          dashSize={2.4}
          gapSize={1.6}
          transparent
          opacity={0.95}
          depthTest={false}
          renderOrder={27}
        />
      ) : null}
      {arcStart && tool === 'arc' ? (
        <NodeDot position={[arcStart.x, arcStart.y, zNode]} color="#f6c445" size={6} />
      ) : null}
      {arcEnd && tool === 'arc' ? (
        <NodeDot position={[arcEnd.x, arcEnd.y, zNode]} color="#f6c445" size={6} hollow />
      ) : null}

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
