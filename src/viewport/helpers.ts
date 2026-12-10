import * as THREE from 'three';
import type { Vec2 } from '../types/project';

export function pointerToWorld(
  clientX: number,
  clientY: number,
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  z: number,
): Vec2 | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -z);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, hit)) return null;
  return { x: hit.x, y: hit.y };
}

export interface SnapOptions {
  gridStep: number;
  snapGrid: boolean;
  /** Shift snaps the point to 45° steps around the anchor. */
  shift: boolean;
  anchor?: Vec2;
}

export function snapPoint(point: Vec2, options: SnapOptions): Vec2 {
  let { x, y } = point;
  if (options.anchor && options.shift) {
    const dx = x - options.anchor.x;
    const dy = y - options.anchor.y;
    const length = Math.hypot(dx, dy);
    if (length > 1e-6) {
      const step = Math.PI / 4;
      const snapped = Math.round(Math.atan2(dy, dx) / step) * step;
      x = options.anchor.x + Math.cos(snapped) * length;
      y = options.anchor.y + Math.sin(snapped) * length;
    }
  }
  if (options.snapGrid && options.gridStep > 0) {
    x = Math.round(x / options.gridStep) * options.gridStep;
    y = Math.round(y / options.gridStep) * options.gridStep;
  }
  return { x, y };
}

export function pointerMovedBeyond(start: Vec2, current: Vec2, threshold = 3): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) >= threshold;
}

export function translateFromGrab(origin: Vec2, grab: Vec2, pointer: Vec2): Vec2 {
  return {
    x: origin.x + pointer.x - grab.x,
    y: origin.y + pointer.y - grab.y,
  };
}

export function anchorForNode(nodes: Vec2[], index: number, closed: boolean): Vec2 | undefined {
  const n = nodes.length;
  if (n < 2) return undefined;
  if (index > 0) return nodes[index - 1];
  if (closed) return nodes[n - 1];
  return nodes[1];
}
