/* eslint-disable react-hooks/immutability -- Three.js camera is an imperative object */
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { pointerToWorld } from './helpers';

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 400;

export function CameraRig() {
  const camera = useThree((state) => state.camera) as THREE.OrthographicCamera;
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as OrbitControlsImpl | null;
  const size = useThree((state) => state.size);
  const view = useUIStore((state) => state.view);
  const viewRequest = useUIStore((state) => state.viewRequest);
  const mode = useUIStore((state) => state.mode);
  const tool = useUIStore((state) => state.tool);
  const setZoom = useUIStore((state) => state.setZoom);
  const work = useProjectStore((state) => state.doc.workArea);

  useEffect(() => {
    if (view === 'front') {
      camera.position.set(0, 0, 1200);
      camera.up.set(0, 1, 0);
    } else if (view === 'top') {
      camera.position.set(0, 1200, 0.01);
      camera.up.set(0, 0, -1);
    } else {
      camera.position.set(900, 750, 900);
      camera.up.set(0, 1, 0);
    }
    camera.lookAt(0, 0, 0);
    const pad = 1.16;
    const baseZoom = Math.min(
      size.width / Math.max(work.width * pad, 1),
      size.height / Math.max(work.height * pad, 1),
    );
    camera.zoom = view === 'iso' ? baseZoom * 0.9 : baseZoom;
    camera.near = 0.1;
    camera.far = 10000;
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    }
    setZoom(camera.zoom);
  }, [camera, controls, view, viewRequest, size.width, size.height, work.width, work.height, setZoom]);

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
        LEFT: (tool === 'pan' ? THREE.MOUSE.PAN : -1) as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: (mode === '2d' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE) as THREE.MOUSE,
      }}
    />
  );
}
