/* eslint-disable react-hooks/immutability -- Three.js camera is an imperative object */
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';

export function CameraRig() {
  const camera = useThree((state) => state.camera) as THREE.OrthographicCamera;
  const controls = useThree((state) => state.controls) as unknown as OrbitControlsImpl | null;
  const size = useThree((state) => state.size);
  const view = useUIStore((state) => state.view);
  const viewRequest = useUIStore((state) => state.viewRequest);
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

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.12}
      rotateSpeed={0.8}
      panSpeed={0.9}
      zoomSpeed={1.1}
      screenSpacePanning
      mouseButtons={{ LEFT: -1 as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }}
    />
  );
}
