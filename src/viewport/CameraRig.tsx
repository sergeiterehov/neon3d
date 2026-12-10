/* eslint-disable react-hooks/immutability -- Three.js camera is an imperative object */
import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { pointerToWorld } from './helpers';

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 400;
const PAD = 1.16;

type Mode = '2d' | '3d';
type View = 'front' | 'top' | 'iso';

interface Pose {
  position: THREE.Vector3;
  up: THREE.Vector3;
  target: THREE.Vector3;
  zoom: number;
}

const VIEWS: Record<View, { position: [number, number, number]; up: [number, number, number]; scale: number }> = {
  front: { position: [0, 0, 1200], up: [0, 1, 0], scale: 1 },
  top: { position: [0, 1200, 0.01], up: [0, 0, -1], scale: 1 },
  // A slight turn from the upper-right corner: enough depth for the base, still
  // readable as a front view of the drawing.
  iso: { position: [430, 330, 1200], up: [0, 1, 0], scale: 0.95 },
};

/** Last pose of each mode, so switching 2D/3D never throws the camera away. */
const remembered: Record<Mode, Pose | null> = { '2d': null, '3d': null };

export function CameraRig() {
  const camera = useThree((state) => state.camera) as THREE.OrthographicCamera;
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as OrbitControlsImpl | null;
  const size = useThree((state) => state.size);
  const view = useUIStore((state) => state.view);
  const viewRequest = useUIStore((state) => state.viewRequest);
  const mode = useUIStore((state) => state.mode);
  const setZoom = useUIStore((state) => state.setZoom);
  const work = useProjectStore((state) => state.doc.workArea);

  const modeRef = useRef<Mode | null>(null);
  const viewRef = useRef(view);
  const requestRef = useRef(viewRequest);

  useEffect(() => {
    const fitZoom = () =>
      Math.min(
        size.width / Math.max(work.width * PAD, 1),
        size.height / Math.max(work.height * PAD, 1),
      );
    const presetOf = (forMode: Mode, forView: View) =>
      VIEWS[forMode === '2d' ? 'front' : forView];
    const defaultPose = (forMode: Mode, forView: View): Pose => {
      const preset = presetOf(forMode, forView);
      return {
        position: new THREE.Vector3(...preset.position),
        up: new THREE.Vector3(...preset.up),
        target: new THREE.Vector3(0, 0, 0),
        zoom: fitZoom() * preset.scale,
      };
    };
    const currentPose = (): Pose => ({
      position: camera.position.clone(),
      up: camera.up.clone(),
      target: (controls?.target ?? new THREE.Vector3()).clone(),
      zoom: camera.zoom,
    });
    const applyPose = (pose: Pose) => {
      camera.position.copy(pose.position);
      camera.up.copy(pose.up);
      camera.near = 0.1;
      camera.far = 10000;
      camera.zoom = pose.zoom;
      camera.lookAt(pose.target);
      camera.updateProjectionMatrix();
      if (controls) {
        controls.target.copy(pose.target);
        controls.update();
      }
      setZoom(pose.zoom);
    };

    if (modeRef.current === null) {
      modeRef.current = mode;
      applyPose(defaultPose(mode, view));
      return;
    }
    if (modeRef.current !== mode) {
      remembered[modeRef.current] = currentPose();
      modeRef.current = mode;
      viewRef.current = view;
      requestRef.current = viewRequest;
      applyPose(remembered[mode] ?? defaultPose(mode, view));
      return;
    }
    if (viewRef.current !== view || requestRef.current !== viewRequest) {
      viewRef.current = view;
      requestRef.current = viewRequest;
      applyPose(defaultPose(mode, view));
      return;
    }
    // The canvas or the work area changed size: keep the orientation, refit the scale.
    const preset = presetOf(mode, view);
    camera.zoom = fitZoom() * preset.scale;
    camera.updateProjectionMatrix();
    setZoom(camera.zoom);
  }, [camera, controls, view, viewRequest, mode, size.width, size.height, work.width, work.height, setZoom]);

  useEffect(() => {
    if (!controls) return;
    const onChange = () => setZoom(camera.zoom);
    controls.addEventListener('change', onChange);
    return () => controls.removeEventListener('change', onChange);
  }, [camera, controls, setZoom]);

  // Trackpad two-finger scroll pans, pinch and mouse wheel zoom around the cursor.
  useEffect(() => {
    const element = gl.domElement;
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();

    const zoomAt = (factor: number, clientX: number, clientY: number) => {
      const before = pointerToWorld(clientX, clientY, element, camera, 0);
      if (!before) return;
      const next = THREE.MathUtils.clamp(camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
      if (Math.abs(next - camera.zoom) < 1e-9) return;
      camera.zoom = next;
      camera.updateProjectionMatrix();
      const after = pointerToWorld(clientX, clientY, element, camera, 0);
      if (after) {
        const dx = before.x - after.x;
        const dy = before.y - after.y;
        camera.position.x += dx;
        camera.position.y += dy;
        if (controls) {
          controls.target.x += dx;
          controls.target.y += dy;
        }
      }
      setZoom(next);
    };

    const onWheel = (event: WheelEvent) => {
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
      const dx = event.deltaX * scale;
      const dy = event.deltaY * scale;
      if (!dx && !dy) return;
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        zoomAt(Math.exp(-dy * 0.012), event.clientX, event.clientY);
        return;
      }
      const trackpad = Math.abs(dx) > 0.5 || Math.abs(dy) < 40;
      if (!trackpad) {
        zoomAt(Math.exp(-dy * 0.0025), event.clientX, event.clientY);
        return;
      }
      if (!controls) return;
      right.setFromMatrixColumn(camera.matrixWorld, 0).setZ(0);
      up.setFromMatrixColumn(camera.matrixWorld, 1).setZ(0);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      if (up.lengthSq() < 1e-6) up.set(0, 1, 0);
      right.normalize();
      up.normalize();
      const k = 1 / Math.max(camera.zoom, 1e-6);
      const px = -dx * k;
      const py = dy * k;
      camera.position.addScaledVector(right, px).addScaledVector(up, py);
      controls.target.addScaledVector(right, px).addScaledVector(up, py);
      controls.update();
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [camera, controls, gl, setZoom]);

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.12}
      rotateSpeed={0.8}
      panSpeed={0.9}
      enableZoom={false}
      enableRotate={mode !== '2d'}
      screenSpacePanning
      mouseButtons={{
        LEFT: -1 as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: (mode === '2d' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE) as THREE.MOUSE,
      }}
    />
  );
}
