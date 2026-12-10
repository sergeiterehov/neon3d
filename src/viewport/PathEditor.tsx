import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line } from './FatLine';
import * as THREE from 'three';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { filletArcAt, flattenSubpath, nearestOnSubpath } from '../path/segments';
import { splitRemainderLine, stripRemainder } from '../path/remainder';
import { nodeKind, translateSubpath } from '../path/edit';
import {
  angleOf,
  arcNodesFromCenter,
  minorArcDirection,
  pointOnCircle,
  signedSweep,
} from '../path/arc';
import { descendantGroupIds, effectivePathIds } from '../path/groups';
import { rootSourceId } from '../path/clones';
import { activeColorId, effectivePathColor } from '../path/colors';
import { isOutlinePath } from '../path/route';
import { trimCutToNetwork, workAreaRing } from '../geometry/cuts';
import { makeId } from '../lib/id';
import type { Subpath, Vec2 } from '../types/project';
import { penContinuation } from '../path/pen';
import { rectOf, subpathInBox } from '../path/select';
import { RulerMarks } from './RulerMarks';
import {
  anchorForNode,
  pointerMovedBeyond,
  pointerToWorld,
  snapPoint,
  translateFromGrab,
} from './helpers';

type DragState =
  | {
      kind: 'node';
      subpathId: string;
      index: number;
      nodeId?: string;
      grab: Vec2;
      origin: Vec2;
      pointerStart: Vec2;
      started: boolean;
    }
  | { kind: 'handle'; subpathId: string; index: number; which: 'in' | 'out' }
  | { kind: 'fillet'; subpathId: string; index: number; ratio: number }
  | { kind: 'pen-new'; subpathId: string; index: number; moved: boolean }
  | {
      kind: 'move';
      start: Vec2;
      originals: Subpath[];
      ids: string[];
      started: boolean;
    }
  | { kind: 'arc-center'; subpathId: string; arcId: string }
  | { kind: 'arc-radius'; subpathId: string; arcId: string }
  | { kind: 'cut'; a: Vec2 }
  | { kind: 'box'; start: Vec2; additive: boolean }
  | { kind: 'ruler'; a: Vec2 }
  | {
      kind: 'ruler-drag';
      rulerId: string;
      mode: 'move' | 'a' | 'b';
      grab: Vec2;
      origin: { a: Vec2; b: Vec2 };
      started: boolean;
    }
  | {
      kind: 'cut-drag';
      cutId: string;
      mode: 'move' | 'a' | 'b';
      grab: Vec2;
      origin: { a: Vec2; b: Vec2 };
      started: boolean;
    };

/** Direction the curve travels through a node; used for shift-sliding. */
function nodeTangent(subpath: Subpath, index: number): Vec2 | null {
  const nodes = subpath.nodes;
  const node = nodes[index];
  if (!node) return null;
  const normalize = (x: number, y: number): Vec2 | null => {
    const length = Math.hypot(x, y);
    return length < 1e-6 ? null : { x: x / length, y: y / length };
  };
  if (node.in && node.out) {
    return normalize(node.out.x - node.in.x, node.out.y - node.in.y);
  }
  if (node.out) return normalize(node.out.x - node.x, node.out.y - node.y);
  if (node.in) return normalize(node.x - node.in.x, node.y - node.in.y);
  const n = nodes.length;
  const prev = subpath.closed || index > 0 ? nodes[(index - 1 + n) % n] : null;
  const next = subpath.closed || index < n - 1 ? nodes[(index + 1) % n] : null;
  if (prev && next) return normalize(next.x - prev.x, next.y - prev.y);
  if (next) return normalize(next.x - node.x, next.y - node.y);
  if (prev) return normalize(node.x - prev.x, node.y - prev.y);
  return null;
}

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
  const showPath = useProjectStore((state) => state.doc.view.layers.path);
  const rawCursor = useUIStore((state) => state.cursor);
  const snapGrid = doc.snapping.grid;
  const penTargetId = useUIStore((state) => state.penTargetId);
  const zoom = useUIStore((state) => state.zoom);
  const setPenTargetId = useUIStore((state) => state.setPenTargetId);
  const overlayOpacity = useProjectStore((state) => state.doc.view.overlayOpacity);
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as { enabled: boolean } | null;

  const arc = useUIStore((state) => state.arc);
  const setArc = useUIStore((state) => state.setArc);
  const { center: arcCenter, start: arcStart, cursor: arcCursor, direction: arcDirection } = arc;

  const zPlane = doc.base.thickness + 0.4;
  const zLine = doc.base.thickness + 0.24;
  const zNode = doc.base.thickness + 0.5;
  const zHandle = doc.base.thickness + 0.58;

  const dragRef = useRef<DragState | null>(null);
  const startDrag = (state: DragState) => {
    dragRef.current = state;
    useUIStore.getState().setDragging(true);
  };
  const [cutDraft, setCutDraft] = useState<{ a: Vec2; b: Vec2 } | null>(null);
  const [rulerDraft, setRulerDraft] = useState<{ a: Vec2; b: Vec2 } | null>(null);
  const [boxDraft, setBoxDraft] = useState<{ a: Vec2; b: Vec2 } | null>(null);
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
  // Nodes are only editable while their path is selected; clearing the
  // selection hides them again.
  const focusedSubpath =
    activeSubpath && !activeSubpath.cloneOf && selectedSet.has(activeSubpath.id)
      ? activeSubpath
      : null;

  const paths = useMemo(
    () =>
      doc.subpaths.map((subpath) => {
        const flat = flattenSubpath(subpath, 0.04);
        const construction = subpath.kind === 'construction';
        // In outline routing the path is only a shape guide, so its own pitch tail
        // must not be drawn: the tape length lives on the runs.
        const remainder = construction || isOutlinePath(doc, subpath)
          ? null
          : stripRemainder(
              subpath,
              doc.tape.cutPitch,
              subpath.seamOffset,
              2,
              doc.tape.cutTolerance,
            );
        // The part of the tape that does not fill a whole pitch is drawn dashed.
        const split = remainder
          ? splitRemainderLine(flat.points, subpath.closed, remainder.from, remainder.tail)
          : { solid: [flat.points], dashed: [] };
        const toLine = (line: Vec2[]): [number, number, number][] =>
          line.map((point) => [point.x, point.y, zLine]);
        return {
          id: subpath.id,
          color: effectivePathColor(doc, subpath),
          construction,
          clone: !!subpath.cloneOf,
          solid: split.solid.map(toLine),
          dashed: split.dashed.map(toLine),
        };
      }),
    [doc, zLine],
  );

  const getWorld = (clientX: number, clientY: number) =>
    pointerToWorld(clientX, clientY, glRef.current.domElement, cameraRef.current, zRef.current);

  const zoomLevel = () => Math.max((cameraRef.current as THREE.OrthographicCamera).zoom || 1, 1e-6);

  // Same snapping as the click handler, so the preview shows the node position.
  const penPreview = useMemo(() => {
    if (tool !== 'pen' || !rawCursor) return null;
    const snapped = snapPoint(rawCursor, {
      gridStep: doc.workArea.gridStep,
      snapGrid,
      shift: false,
    });
    const target = penContinuation(
      doc,
      activeId,
      penTargetId,
      snapped,
      12 / Math.max(zoom, 1e-6),
    );
    const last = target?.nodes[target.nodes.length - 1];
    if (!last) return null;
    return { from: last, to: snapped };
  }, [tool, rawCursor, doc, activeId, snapGrid, penTargetId, zoom]);

  const arcRadius =
    arcCenter && arcStart
      ? Math.hypot(arcStart.x - arcCenter.x, arcStart.y - arcCenter.y)
      : 0;

  const arcCircle = useMemo(() => {
    if (!arcCenter || arcRadius < 1e-6) return null;
    const points: [number, number, number][] = [];
    for (let index = 0; index <= 96; index += 1) {
      const angle = (index / 96) * Math.PI * 2;
      points.push([
        arcCenter.x + Math.cos(angle) * arcRadius,
        arcCenter.y + Math.sin(angle) * arcRadius,
        zLine,
      ]);
    }
    return points;
  }, [arcCenter, arcRadius, zLine]);

  const arcPreview = useMemo(() => {
    if (!arcCenter || !arcStart || !arcCursor || arcRadius < 1e-6) return null;
    const startAngle = angleOf(arcCenter, arcStart);
    const endAngle = angleOf(arcCenter, arcCursor);
    const direction = arcDirection ?? minorArcDirection(startAngle, endAngle);
    if (Math.abs(signedSweep(startAngle, endAngle, direction)) < 1e-6) return null;
    const nodes = arcNodesFromCenter({
      center: arcCenter,
      radius: arcRadius,
      startAngle,
      endAngle,
      direction,
    });
    const preview: Subpath = { id: 'arc-preview', nodes, closed: false, seamOffset: 0 };
    const flat = flattenSubpath(preview, 0.15);
    if (flat.points.length < 2) return null;
    return flat.points.map((p) => [p.x, p.y, zLine] as [number, number, number]);
  }, [arcCenter, arcStart, arcCursor, arcRadius, arcDirection, zLine]);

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
    startDrag({ kind: 'move', start: world, originals, ids, started: false });
    if (controlsRef.current) controlsRef.current.enabled = false;
    try {
      glRef.current.domElement.setPointerCapture(pointerId);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const applyMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const world = getWorld(event.clientX, event.clientY);
      if (!world) return;
      const project = useProjectStore.getState();
      if (drag.kind === 'cut') {
        setCutDraft({ a: drag.a, b: world });
        return;
      }
      if (drag.kind === 'ruler') {
        setRulerDraft({ a: drag.a, b: world });
        return;
      }
      if (drag.kind === 'box') {
        setBoxDraft({ a: drag.start, b: world });
        return;
      }
      if (drag.kind === 'ruler-drag') {
        let dx = world.x - drag.grab.x;
        let dy = world.y - drag.grab.y;
        const step = project.doc.workArea.gridStep;
        if (project.doc.snapping.grid && step > 0) {
          dx = Math.round(dx / step) * step;
          dy = Math.round(dy / step) * step;
        }
        if (!drag.started) {
          if (Math.hypot(dx, dy) < 0.5) return;
          drag.started = true;
          project.beginHistory();
        }
        const a = drag.mode === 'b' ? drag.origin.a : { x: drag.origin.a.x + dx, y: drag.origin.a.y + dy };
        const b = drag.mode === 'a' ? drag.origin.b : { x: drag.origin.b.x + dx, y: drag.origin.b.y + dy };
        project.setRulerPoints(drag.rulerId, a, b);
        return;
      }
      if (drag.kind === 'cut-drag') {
        let dx = world.x - drag.grab.x;
        let dy = world.y - drag.grab.y;
        const step = project.doc.workArea.gridStep;
        if (project.doc.snapping.grid && step > 0) {
          dx = Math.round(dx / step) * step;
          dy = Math.round(dy / step) * step;
        }
        if (drag.mode !== 'move' && event.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        if (!drag.started) {
          if (Math.hypot(dx, dy) < 0.5) return;
          drag.started = true;
          project.beginHistory();
        }
        project.mutate((draft) => {
          const cut = draft.cut.cuts.find((item) => item.id === drag.cutId);
          if (!cut) return;
          if (drag.mode !== 'b') {
            cut.a = { x: drag.origin.a.x + dx, y: drag.origin.a.y + dy };
          }
          if (drag.mode !== 'a') {
            cut.b = { x: drag.origin.b.x + dx, y: drag.origin.b.y + dy };
          }
        });
        return;
      }
      if (drag.kind === 'move') {
        let dx = world.x - drag.start.x;
        let dy = world.y - drag.start.y;
        if (event.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const step = project.doc.workArea.gridStep;
        if (project.doc.snapping.grid && step > 0) {
          dx = Math.round(dx / step) * step;
          dy = Math.round(dy / step) * step;
        }
        if (!drag.started) {
          if (Math.hypot(dx, dy) < 0.5) return;
          drag.started = true;
          project.beginHistory();
        }
        const moving = new Set(drag.ids);
        project.mutate((draft) => {
          for (const original of drag.originals) {
            const index = draft.subpaths.findIndex((subpath) => subpath.id === original.id);
            if (index < 0) continue;
            if (original.cloneOf) {
              const rootId = rootSourceId(project.doc.subpaths, original.id);
              if (rootId && moving.has(rootId)) continue;
              const offset = original.cloneOffset ?? { x: 0, y: 0 };
              draft.subpaths[index] = {
                ...original,
                cloneOffset: { x: offset.x + dx, y: offset.y + dy },
              };
              continue;
            }
            draft.subpaths[index] = translateSubpath(original, dx, dy);
          }
        });
        return;
      }
      const current = project.doc;
      const subpath = current.subpaths.find((sp) => sp.id === drag.subpathId);
      if (!subpath) return;
      let nodePointer = world;
      if (drag.kind === 'node') {
        if (!drag.started) {
          if (
            !pointerMovedBeyond(drag.pointerStart, {
              x: event.clientX,
              y: event.clientY,
            })
          ) {
            return;
          }
          drag.started = true;
          project.beginHistory();
        }
        nodePointer = translateFromGrab(drag.origin, drag.grab, world);
      }
      if (drag.kind === 'arc-radius') {
        const subpath = project.doc.subpaths.find((item) => item.id === drag.subpathId);
        const arcItem = subpath?.arcs?.find((item) => item.id === drag.arcId);
        if (!arcItem) return;
        const radius = Math.hypot(world.x - arcItem.center.x, world.y - arcItem.center.y);
        project.setArcRadius(drag.subpathId, drag.arcId, Math.max(1, radius));
        return;
      }
      if (drag.kind === 'arc-center') {
        const snappedCenter = snapPoint(world, {
          gridStep: project.doc.workArea.gridStep,
          snapGrid: current.snapping.grid,
          shift: false,
        });
        project.moveArcCenter(drag.subpathId, drag.arcId, snappedCenter.x, snappedCenter.y);
        return;
      }
      if (drag.kind === 'handle') {
        project.setNodeHandle(drag.subpathId, drag.index, drag.which, world.x, world.y);
        return;
      }
      if (drag.kind === 'fillet') {
        const corner = subpath.nodes[drag.index];
        if (!corner) return;
        const reach = Math.hypot(world.x - corner.x, world.y - corner.y);
        project.setNodeFillet(drag.subpathId, drag.index, Math.max(0.1, reach * drag.ratio), false);
        return;
      }
      if (drag.kind === 'node' && drag.nodeId) {
        const found = subpath.nodes.findIndex((item) => item.id === drag.nodeId);
        if (found < 0) return;
        drag.index = found;
      }
      const arcEndpoint =
        drag.kind === 'node'
          ? subpath.arcs?.find(
              (item) =>
                item.startNodeId === subpath.nodes[drag.index]?.id ||
                item.endNodeId === subpath.nodes[drag.index]?.id,
            )
          : undefined;
      if (arcEndpoint) {
        // Angle handles only rotate: keep the arc radius untouched.
        const firstNode = subpath.nodes.find((item) => item.id === arcEndpoint.startNodeId);
        const radius =
          arcEndpoint.radius ??
          (firstNode
            ? Math.hypot(firstNode.x - arcEndpoint.center.x, firstNode.y - arcEndpoint.center.y)
            : 0);
        if (radius < 1e-6) return;
        const angle = Math.atan2(
          nodePointer.y - arcEndpoint.center.y,
          nodePointer.x - arcEndpoint.center.x,
        );
        project.setNodePosition(
          drag.subpathId,
          drag.index,
          arcEndpoint.center.x + Math.cos(angle) * radius,
          arcEndpoint.center.y + Math.sin(angle) * radius,
          false,
        );
        return;
      }
      const node = subpath.nodes[drag.index];
      if (!node) return;
      const tangent = event.shiftKey
        ? nodeTangent(subpath, drag.index)
        : null;
      if (tangent) {
        // Shift slides the node along its own tangent, so the profile keeps its
        // shape and the Bézier handles travel with the node.
        const dx = nodePointer.x - node.x;
        const dy = nodePointer.y - node.y;
        const along = dx * tangent.x + dy * tangent.y;
        const moved = { x: node.x + tangent.x * along, y: node.y + tangent.y * along };
        const snapped = snapPoint(moved, {
          gridStep: current.workArea.gridStep,
          snapGrid: current.snapping.grid,
          shift: false,
        });
        project.setNodePosition(drag.subpathId, drag.index, snapped.x, snapped.y, false);
        return;
      }
      const snapped = snapPoint(nodePointer, {
        gridStep: current.workArea.gridStep,
        snapGrid: current.snapping.grid,
        shift: false,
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
            targetNode.kind = 'smooth';
          });
        }
        return;
      }
      project.setNodePosition(drag.subpathId, drag.index, snapped.x, snapped.y, false);
    };

    // Pointer events can arrive several times per frame: apply the last position
    // once per frame, and always the exact release position.
    let frame = 0;
    let pending: PointerEvent | null = null;
    const flush = () => {
      frame = 0;
      const last = pending;
      pending = null;
      if (last) applyMove(last);
    };
    const onMove = (event: PointerEvent) => {
      if (!dragRef.current) return;
      pending = event;
      if (!frame) frame = requestAnimationFrame(flush);
    };

    const onUp = (event: PointerEvent) => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      pending = null;
      if (dragRef.current) applyMove(event);
      const drag = dragRef.current;
      dragRef.current = null;
      useUIStore.getState().setDragging(false);
      if (controlsRef.current) controlsRef.current.enabled = true;
      try {
        glRef.current.domElement.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      if (drag?.kind === 'cut-drag') {
        if (!drag.started) return;
        const project = useProjectStore.getState();
        const cut = project.doc.cut.cuts.find((item) => item.id === drag.cutId);
        if (!cut) return;
        const others = project.doc.cut.cuts
          .filter((item) => item.id !== cut.id)
          .map((item) => ({ a: item.a, b: item.b }));
        const trimmed = trimCutToNetwork(
          workAreaRing(project.doc.workArea),
          others,
          cut.a,
          cut.b,
        );
        const moved =
          Math.hypot(trimmed.a.x - cut.a.x, trimmed.a.y - cut.a.y) > 1e-6 ||
          Math.hypot(trimmed.b.x - cut.b.x, trimmed.b.y - cut.b.y) > 1e-6;
        if (moved) {
          project.mutate((draft) => {
            const target = draft.cut.cuts.find((item) => item.id === cut.id);
            if (!target) return;
            target.a = trimmed.a;
            target.b = trimmed.b;
          });
        }
        return;
      }
      if (drag?.kind === 'cut') {
        const world = getWorld(event.clientX, event.clientY);
        const project = useProjectStore.getState();
        const ui = useUIStore.getState();
        if (world && Math.hypot(world.x - drag.a.x, world.y - drag.a.y) > 3) {
          const trimmed = trimCutToNetwork(
            workAreaRing(project.doc.workArea),
            project.doc.cut.cuts.map((cut) => ({ a: cut.a, b: cut.b })),
            drag.a,
            world,
          );
          const id = project.addCut(trimmed.a, trimmed.b);
          if (!project.doc.cut.enabled) project.setCutEnabled(true);
          project.clearSelection();
          ui.setSelectedCut(id);
          ui.setRightTab('seam');
        }
        setCutDraft(null);
        return;
      }
      if (drag?.kind === 'box') {
        const world = getWorld(event.clientX, event.clientY) ?? drag.start;
        const project = useProjectStore.getState();
        const ui = useUIStore.getState();
        setBoxDraft(null);
        const zoom = zoomLevel();
        const widthPx = Math.abs(world.x - drag.start.x) * zoom;
        const heightPx = Math.abs(world.y - drag.start.y) * zoom;
        if (widthPx < 4 && heightPx < 4) {
          if (!drag.additive) {
            project.clearSelection();
            ui.setSelectedRuler(null);
          }
          return;
        }
        const rect = rectOf(drag.start, world);
        const mode = world.x >= drag.start.x ? 'window' : 'crossing';
        const hits = project.doc.subpaths
          .filter((subpath) => subpathInBox(subpath, rect, mode))
          .map((subpath) => subpath.id);
        const base = drag.additive ? project.selectedPathIds : [];
        project.selectPaths(Array.from(new Set([...base, ...hits])));
        if (hits.length > 0) ui.setRightTab('path');
        ui.setSelectedCut(null);
        ui.setSelectedRuler(null);
        return;
      }
      if (drag?.kind === 'ruler') {
        const world = getWorld(event.clientX, event.clientY);
        const project = useProjectStore.getState();
        const ui = useUIStore.getState();
        if (world && Math.hypot(world.x - drag.a.x, world.y - drag.a.y) > 1) {
          const id = project.addRuler(drag.a, world);
          project.clearSelection();
          ui.setSelectedRuler(id);
          ui.setRightTab('ruler');
          // Rulers are annotations: go back to select so the new one can be dragged.
          ui.setTool('select');
        }
        setRulerDraft(null);
        return;
      }
      if (!drag || drag.kind !== 'node') return;
      if (!drag.started) return;
      if (!useProjectStore.getState().doc.snapping.magnet) return;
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

    const onCancel = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      pending = null;
      dragRef.current = null;
      useUIStore.getState().setDragging(false);
      if (controlsRef.current) controlsRef.current.enabled = true;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [t]);

  const beginDrag = (
    event: ThreeEvent<PointerEvent>,
    state: DragState,
    recordHistory = true,
  ) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (recordHistory) useProjectStore.getState().beginHistory();
    startDrag(state);
    if (controlsRef.current) controlsRef.current.enabled = false;
    try {
      glRef.current.domElement.setPointerCapture(event.nativeEvent.pointerId);
    } catch {
      // ignore
    }
  };

  const onNodeDown = (event: ThreeEvent<PointerEvent>, subpathId: string, index: number) => {
    if (event.button !== 0) return;
    const project = useProjectStore.getState();
    // Clicking the first node of the path being drawn closes it, so that node must
    // not start a node drag.
    if (index === 0 && useUIStore.getState().tool === 'pen' && subpathId === penTargetId) {
      const subpath = project.doc.subpaths.find((sp) => sp.id === subpathId);
      if (subpath && !subpath.closed && subpath.nodes.length >= 2) {
        event.stopPropagation();
        closePenPath(subpath);
        return;
      }
    }
    useUIStore.getState().setSelectedCut(null);
    useProjectStore.getState().selectNode(subpathId, index);
    const node = project.doc.subpaths.find((subpath) => subpath.id === subpathId)?.nodes[index];
    if (!node) return;
    const nodeId = node.id;
    const grab =
      getWorld(event.nativeEvent.clientX, event.nativeEvent.clientY) ?? { x: node.x, y: node.y };
    beginDrag(
      event,
      {
        kind: 'node',
        subpathId,
        index,
        nodeId,
        grab,
        origin: { x: node.x, y: node.y },
        pointerStart: { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY },
        started: false,
      },
      false,
    );
  };

  const onFilletDown = (
    event: ThreeEvent<PointerEvent>,
    subpathId: string,
    index: number,
    ratio: number,
  ) => {
    if (event.button !== 0) return;
    useUIStore.getState().setSelectedCut(null);
    beginDrag(event, { kind: 'fillet', subpathId, index, ratio });
  };

  const onHandleDown = (
    event: ThreeEvent<PointerEvent>,
    subpathId: string,
    index: number,
    which: 'in' | 'out',
  ) => {
    if (event.button !== 0) return;
    useUIStore.getState().setSelectedCut(null);
    beginDrag(event, { kind: 'handle', subpathId, index, which });
  };

  const onArcRadiusDown = (
    event: ThreeEvent<PointerEvent>,
    subpathId: string,
    arcId: string,
  ) => {
    if (event.button !== 0) return;
    useUIStore.getState().setSelectedCut(null);
    useProjectStore.getState().selectPath(subpathId);
    beginDrag(event, { kind: 'arc-radius', subpathId, arcId });
  };

  const onArcCenterDown = (
    event: ThreeEvent<PointerEvent>,
    subpathId: string,
    arcId: string,
  ) => {
    if (event.button !== 0) return;
    useUIStore.getState().setSelectedCut(null);
    useProjectStore.getState().selectPath(subpathId);
    beginDrag(event, { kind: 'arc-center', subpathId, arcId });
  };

  const onPlaneMove = (event: ThreeEvent<PointerEvent>) => {
    const world = getWorld(event.nativeEvent.clientX, event.nativeEvent.clientY);
    if (!world) return;
    const key = `${world.x.toFixed(2)}:${world.y.toFixed(2)}`;
    if (key !== cursorRef.current) {
      cursorRef.current = key;
      useUIStore.getState().setCursor({ x: world.x, y: world.y });
    }
    if (tool === 'arc' && arcCenter && arcStart) {
      if (!arcDirection) {
        const startAngle = angleOf(arcCenter, arcStart);
        const cursorAngle = angleOf(arcCenter, world);
        const delta = Math.atan2(
          Math.sin(cursorAngle - startAngle),
          Math.cos(cursorAngle - startAngle),
        );
        if (Math.abs(delta) > 1e-3) {
          setArc({ cursor: world, direction: delta >= 0 ? 1 : -1 });
          return;
        }
        return;
      }
      setArc({ cursor: world });
    }
  };

  const arcClick = (world: Vec2) => {
    const project = useProjectStore.getState();
    const current = project.doc;
    const snapped = snapPoint(world, {
      gridStep: current.workArea.gridStep,
      snapGrid: current.snapping.grid,
      shift: false,
    });
    if (!arcCenter) {
      setArc({ center: snapped });
      return;
    }
    if (!arcStart) {
      if (Math.hypot(snapped.x - arcCenter.x, snapped.y - arcCenter.y) < 1e-6) return;
      setArc({ start: snapped, cursor: snapped });
      return;
    }
    const active = current.subpaths.find(
      (subpath) => subpath.id === project.activeSubpathId && !subpath.closed,
    );
    const last = active?.nodes[active.nodes.length - 1];
    const attachId =
      active && last && Math.hypot(last.x - arcStart.x, last.y - arcStart.y) < 0.01
        ? active.id
        : null;
    const pathId = project.addArc(arcCenter, arcStart, snapped, attachId, arcDirection);
    if (!pathId) return;
    setArc({ center: null, start: null, cursor: null });
  };

  const pickCut = (world: Vec2, tolerance: number) => {
    const { cut } = useProjectStore.getState().doc;
    if (!cut.enabled) return undefined;
    return cut.cuts.find((line) => {
      const dx = line.b.x - line.a.x;
      const dy = line.b.y - line.a.y;
      const length = Math.hypot(dx, dy);
      if (length < 1e-6) return false;
      const t = ((world.x - line.a.x) * dx + (world.y - line.a.y) * dy) / (length * length);
      if (t < -0.05 || t > 1.05) return false;
      return Math.abs(dx * (world.y - line.a.y) - dy * (world.x - line.a.x)) / length <= tolerance;
    });
  };

  const pickRuler = (world: Vec2, tolerance: number) => {
    const rulers = useProjectStore.getState().doc.rulers;
    let best: { ruler: (typeof rulers)[number]; distance: number } | null = null;
    for (const ruler of rulers) {
      const dx = ruler.b.x - ruler.a.x;
      const dy = ruler.b.y - ruler.a.y;
      const lengthSq = dx * dx + dy * dy;
      if (lengthSq < 1e-6) continue;
      const t = ((world.x - ruler.a.x) * dx + (world.y - ruler.a.y) * dy) / lengthSq;
      const clamped = Math.max(0, Math.min(1, t));
      const px = ruler.a.x + dx * clamped;
      const py = ruler.a.y + dy * clamped;
      const distance = Math.hypot(world.x - px, world.y - py);
      if (distance > tolerance) continue;
      if (!best || distance < best.distance) best = { ruler, distance };
    }
    return best?.ruler;
  };

  const onPlaneContextMenu = (event: ThreeEvent<MouseEvent>) => {
    const ui = useUIStore.getState();
    const project = useProjectStore.getState();
    // Right click finishes the line while drawing (see useShortcuts).
    if (ui.tool === 'pen' || ui.tool === 'arc') return;
    const native = event.nativeEvent;
    if (!getWorld(native.clientX, native.clientY)) return;
    event.stopPropagation();
    native.preventDefault();
    const world = getWorld(native.clientX, native.clientY);
    if (!world) return;
    const position = { x: native.clientX, y: native.clientY };
    const cut = pickCut(world, 8 / zoomLevel());
    if (cut) {
      project.clearSelection();
      ui.setSelectedPiece(null);
      ui.setSelectedCut(cut.id);
      ui.setRightTab('seam');
      ui.setCanvasMenu({ ...position, value: `cut:${cut.id}` });
      return;
    }
    const hit = pickPath(world);
    if (!hit) {
      ui.setCanvasMenu(null);
      return;
    }
    const hitGroup = project.doc.subpaths.find((subpath) => subpath.id === hit)?.groupId;
    const insideSelectedGroup =
      !!hitGroup &&
      project.selectedGroupIds.some((groupId) =>
        descendantGroupIds(project.doc.groups, groupId).has(hitGroup),
      );
    if (!insideSelectedGroup && !project.selectedPathIds.includes(hit)) {
      project.selectPath(hit);
    }
    ui.setSelectedCut(null);
    ui.setSelectedPiece(null);
    ui.setRightTab('path');
    ui.setCanvasMenu({ ...position, value: `path:${hit}` });
  };

  const onPlaneDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    const ui = useUIStore.getState();
    const project = useProjectStore.getState();
    const world = getWorld(event.nativeEvent.clientX, event.nativeEvent.clientY);
    if (!world) return;
    if (ui.tool === 'cut') {
      event.stopPropagation();
      project.clearSelection();
      ui.setSelectedCut(null);
      startDrag({ kind: 'cut', a: world });
      setCutDraft({ a: world, b: world });
      if (controlsRef.current) controlsRef.current.enabled = false;
      try {
        glRef.current.domElement.setPointerCapture(event.nativeEvent.pointerId);
      } catch {
        // ignore
      }
      return;
    }
    if (ui.tool === 'ruler') {
      event.stopPropagation();
      project.clearSelection();
      ui.setSelectedCut(null);
      ui.setSelectedRuler(null);
      startDrag({ kind: 'ruler', a: world });
      setRulerDraft({ a: world, b: world });
      if (controlsRef.current) controlsRef.current.enabled = false;
      try {
        glRef.current.domElement.setPointerCapture(event.nativeEvent.pointerId);
      } catch {
        // ignore
      }
      return;
    }
    if (ui.tool === 'arc') {
      event.stopPropagation();
      ui.setSelectedCut(null);
      arcClick(world);
      return;
    }
    if (ui.tool === 'select') {
      const hitCut = pickCut(world, 8 / zoomLevel());
      if (hitCut) {
        project.clearSelection();
        ui.setSelectedRuler(null);
        ui.setSelectedCut(hitCut.id);
        ui.setRightTab('seam');
        const handle = 9 / zoomLevel();
        const mode: 'move' | 'a' | 'b' =
          Math.hypot(world.x - hitCut.a.x, world.y - hitCut.a.y) <= handle
            ? 'a'
            : Math.hypot(world.x - hitCut.b.x, world.y - hitCut.b.y) <= handle
              ? 'b'
              : 'move';
        startDrag({
          kind: 'cut-drag',
          cutId: hitCut.id,
          mode,
          grab: world,
          origin: { a: { ...hitCut.a }, b: { ...hitCut.b } },
          started: false,
        });
        if (controlsRef.current) controlsRef.current.enabled = false;
        try {
          glRef.current.domElement.setPointerCapture(event.nativeEvent.pointerId);
        } catch {
          // ignore
        }
        return;
      }
      const hitRuler = pickRuler(world, 8 / zoomLevel());
      if (hitRuler) {
        project.clearSelection();
        ui.setSelectedCut(null);
        ui.setSelectedRuler(hitRuler.id);
        ui.setRightTab('ruler');
        const handle = 9 / zoomLevel();
        const mode: 'move' | 'a' | 'b' =
          Math.hypot(world.x - hitRuler.a.x, world.y - hitRuler.a.y) <= handle
            ? 'a'
            : Math.hypot(world.x - hitRuler.b.x, world.y - hitRuler.b.y) <= handle
              ? 'b'
              : 'move';
        startDrag({
          kind: 'ruler-drag',
          rulerId: hitRuler.id,
          mode,
          grab: world,
          origin: { a: { ...hitRuler.a }, b: { ...hitRuler.b } },
          started: false,
        });
        if (controlsRef.current) controlsRef.current.enabled = false;
        try {
          glRef.current.domElement.setPointerCapture(event.nativeEvent.pointerId);
        } catch {
          // ignore
        }
        return;
      }
      ui.setSelectedCut(null);
      ui.setSelectedRuler(null);
      const hit = pickPath(world);
      if (!hit) {
        startDrag({
          kind: 'box',
          start: world,
          additive: event.shiftKey || event.metaKey || event.ctrlKey,
        });
        setBoxDraft({ a: world, b: world });
        if (controlsRef.current) controlsRef.current.enabled = false;
        try {
          glRef.current.domElement.setPointerCapture(event.nativeEvent.pointerId);
        } catch {
          // ignore
        }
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
      ui.setRightTab('path');
      startMove(world, event.nativeEvent.pointerId);
      return;
    }
    if (ui.tool !== 'pen') return;
    event.stopPropagation();
    const current = project.doc;
    const snapped = snapPoint(world, {
      gridStep: current.workArea.gridStep,
      snapGrid,
      shift: false,
    });
    // A finished line releases the focus (activeSubpathId === null) so the next
    // click starts a fresh path even though the tool stays active.
    const candidate = penContinuation(
      current,
      project.activeSubpathId,
      penTargetId,
      snapped,
      12 / zoomLevel(),
    );
    if (!candidate) {
      const id = makeId('path');
      const groupId =
        project.selectedGroupIds.length === 1 ? project.selectedGroupIds[0] : null;
      project.beginHistory();
      project.mutate((draft) => {
        draft.subpaths.push({
          id,
          nodes: [{ x: snapped.x, y: snapped.y }],
          closed: false,
          seamOffset: 0,
          groupId,
          colorId: activeColorId(draft),
        });
      });
      project.setActiveSubpath(id);
      project.selectNode(id, 0);
      setPenTargetId(id);
      startDrag({ kind: 'pen-new', subpathId: id, index: 0, moved: false });
      if (controlsRef.current) controlsRef.current.enabled = false;
      return;
    }
    const subpath = candidate;
    setPenTargetId(subpath.id);
    if (subpath.nodes.length >= 2) {
      const first = subpath.nodes[0];
      const tolerance = 11 / zoomLevel();
      if (Math.hypot(snapped.x - first.x, snapped.y - first.y) <= tolerance) {
        closePenPath(subpath);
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
    startDrag({ kind: 'pen-new', subpathId: subpath.id, index, moved: false });
    if (controlsRef.current) controlsRef.current.enabled = false;
  };

  /** Closes the path being drawn and leaves the pen tool. */
  const closePenPath = (subpath: Subpath) => {
    const project = useProjectStore.getState();
    const current = project.doc;
    project.toggleClosed(subpath.id);
    const updated = useProjectStore.getState().doc.subpaths.find((sp) => sp.id === subpath.id);
    if (updated && useProjectStore.getState().doc.snapping.magnet) {
      project.applyMagnet(
        subpath.id,
        updated.nodes.length - 1,
        current.tape.cutPitch,
        current.tape.snapTolerance,
      );
    }
    useUIStore.getState().setTool('select');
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

  // Fillet nodes get a handle on their arc midpoint that drags the radius.
  const selectedFillet = useMemo(() => {
    if (!selection || !activeSubpath || !selectedNode) return null;
    if (nodeKind(selectedNode) !== 'fillet') return null;
    const arc = filletArcAt(activeSubpath, selection.nodeIndex);
    if (!arc) return null;
    const midAngle = arc.startAngle + arc.sweep / 2;
    const handle = pointOnCircle(arc.center, arc.radius, midAngle);
    const reach = Math.hypot(handle.x - selectedNode.x, handle.y - selectedNode.y);
    return { handle, node: selectedNode, ratio: reach > 1e-6 ? arc.radius / reach : 0 };
  }, [activeSubpath, selectedNode, selection]);

  return (
    <group>
      <mesh
        position={[0, 0, zPlane]}
        onPointerDown={onPlaneDown}
        onPointerMove={onPlaneMove}
        onContextMenu={onPlaneContextMenu}
        onPointerLeave={() => useUIStore.getState().setCursor(null)}
        onDoubleClick={onPlaneDoubleClick}
      >
        <planeGeometry args={[30000, 30000]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>

      {showPath
        ? paths.map(({ id, solid, dashed, color: pathColor, construction, clone }) => {
            const editing = tool === 'pen' || tool === 'arc';
            const selected = selectedSet.has(id) || (editing && id === activeId);
            const dimmed = mode === '2d' && selectedSet.size > 0 && !selected;
            const opacity = (dimmed ? 0.45 : selected ? 1 : 0.7) * overlayOpacity;
            // A linked clone is read-only, so its selection reads violet, not teal.
            const stroke = selected ? (clone ? '#c9a7ff' : '#2ee6c5') : pathColor;
            return (
              <group key={id}>
                {solid.map((points, lineIndex) =>
                  points.length < 2 ? null : (
                    <Line
                      key={`solid-${lineIndex}`}
                      points={points}
                      color={stroke}
                      lineWidth={selected ? 2.4 : 1.4}
                      dashed={construction}
                      dashSize={2.5}
                      gapSize={2}
                      transparent
                      opacity={opacity}
                      depthTest={false}
                      renderOrder={25}
                    />
                  ),
                )}
                {dashed.map((points, lineIndex) =>
                  points.length < 2 ? null : (
                    <Line
                      key={`dashed-${lineIndex}`}
                      points={points}
                      color={stroke}
                      lineWidth={selected ? 2.2 : 1.3}
                      dashed
                      dashSize={2.5}
                      gapSize={2}
                      transparent
                      opacity={opacity * 0.7}
                      depthTest={false}
                      renderOrder={25}
                    />
                  ),
                )}
              </group>
            );
          })
        : null}

      {tool === 'pen' && penPreview
        ? (() => {
            return (
              <Line
                points={[
                  [penPreview.from.x, penPreview.from.y, zLine],
                  [penPreview.to.x, penPreview.to.y, zLine],
                ]}
                color="#2ee6c5"
                lineWidth={1.4}
                dashed
                dashSize={4}
                gapSize={3}
                transparent
                opacity={0.8}
                depthTest={false}
                renderOrder={28}
              />
            );
          })()
        : null}

      {showPath && focusedSubpath
        ? focusedSubpath.nodes.map((node, index) => {
            const selected =
              selection?.subpathId === focusedSubpath.id && selection.nodeIndex === index;
            const isFirst = index === 0;
            return (
              <NodeDot
                key={`${focusedSubpath.id}-node-${index}`}
                position={[node.x, node.y, zNode]}
                color={selected ? '#2ee6c5' : isFirst && tool === 'pen' ? '#f6c445' : '#d8e2ec'}
                selected={selected}
                hollow={!selected && !(isFirst && tool === 'pen')}
                opacity={overlayOpacity}
                onPointerDown={(event) => onNodeDown(event, focusedSubpath.id, index)}
              />
            );
          })
        : null}

      {boxDraft ? (
        <Line
          points={[
            [boxDraft.a.x, boxDraft.a.y, zNode],
            [boxDraft.b.x, boxDraft.a.y, zNode],
            [boxDraft.b.x, boxDraft.b.y, zNode],
            [boxDraft.a.x, boxDraft.b.y, zNode],
            [boxDraft.a.x, boxDraft.a.y, zNode],
          ]}
          color={boxDraft.b.x >= boxDraft.a.x ? '#5b8def' : '#7bd88f'}
          lineWidth={1.4}
          dashed
          dashSize={4}
          gapSize={3}
          depthTest={false}
          renderOrder={30}
        />
      ) : null}

      <RulerMarks draft={rulerDraft} />

      {cutDraft ? (
        <Line
          points={[
            [cutDraft.a.x, cutDraft.a.y, zNode],
            [cutDraft.b.x, cutDraft.b.y, zNode],
          ]}
          color="#ff4d4d"
          lineWidth={2}
          dashed
          dashSize={3}
          gapSize={2}
          depthTest={false}
          renderOrder={30}
        />
      ) : null}
      {arcCircle ? (
        <Line
          points={arcCircle}
          color="#f6c445"
          lineWidth={0.8}
          dashed
          dashSize={3}
          gapSize={3}
          transparent
          opacity={0.35}
          depthTest={false}
          renderOrder={26}
        />
      ) : null}
      {arcPreview ? (
        <Line
          points={arcPreview}
          color="#f6c445"
          lineWidth={1.8}
          transparent
          opacity={0.95}
          depthTest={false}
          renderOrder={27}
        />
      ) : null}
      {arcCenter && tool === 'arc' ? (
        <NodeDot
          position={[arcCenter.x, arcCenter.y, zNode]}
          color="#f6c445"
          size={6}
          hollow={!!arcStart}
        />
      ) : null}
      {arcStart && tool === 'arc' ? (
        <NodeDot position={[arcStart.x, arcStart.y, zNode]} color="#f6c445" size={6} />
      ) : null}

      {showPath && activeSubpath?.arcs?.length
        ? activeSubpath.arcs.map((arcItem) => {
            const startIndex = activeSubpath.nodes.findIndex(
              (item) => item.id === arcItem.startNodeId,
            );
            const endIndex = activeSubpath.nodes.findIndex(
              (item) => item.id === arcItem.endNodeId,
            );
            const startPoint = activeSubpath.nodes[startIndex];
            const endPoint = activeSubpath.nodes[endIndex];
            if (!startPoint || !endPoint) return null;
            const radius =
              arcItem.radius ??
              Math.hypot(startPoint.x - arcItem.center.x, startPoint.y - arcItem.center.y);
            const startAngle = angleOf(arcItem.center, startPoint);
            const endAngle = angleOf(arcItem.center, endPoint);
            const midAngle =
              startAngle + signedSweep(startAngle, endAngle, arcItem.direction) / 2;
            const mid = pointOnCircle(arcItem.center, radius, midAngle);
            return (
              <group key={arcItem.id}>
                <NodeDot
                  position={[arcItem.center.x, arcItem.center.y, zNode]}
                  color="#f6c445"
                  size={5.5}
                  hollow
                  opacity={overlayOpacity * 0.9}
                  onPointerDown={(event) =>
                    onArcCenterDown(event, activeSubpath.id, arcItem.id)
                  }
                />
                <NodeDot
                  position={[mid.x, mid.y, zNode]}
                  color="#f6a623"
                  size={6}
                  opacity={overlayOpacity}
                  onPointerDown={(event) =>
                    onArcRadiusDown(event, activeSubpath.id, arcItem.id)
                  }
                />
              </group>
            );
          })
        : null}

      {selectedFillet && selection ? (
        <>
          <Line
            points={[
              [selectedFillet.node.x, selectedFillet.node.y, zHandle],
              [selectedFillet.handle.x, selectedFillet.handle.y, zHandle],
            ]}
            color="#c9a7ff"
            lineWidth={1}
            dashed
            dashSize={2}
            gapSize={2}
            depthTest={false}
            renderOrder={26}
          />
          <NodeDot
            position={[selectedFillet.handle.x, selectedFillet.handle.y, zHandle]}
            color="#c9a7ff"
            size={6}
            onPointerDown={(event) =>
              onFilletDown(
                event,
                selection.subpathId,
                selection.nodeIndex,
                selectedFillet.ratio,
              )
            }
          />
        </>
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
