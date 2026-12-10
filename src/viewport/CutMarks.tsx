import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { modulo } from '../path/strip';
import { usePlanStore } from '../store/planStore';
import { pointAlongPolyline, polylineLength } from '../geometry/polyline';

function Segments({
  vertices,
  color,
  opacity,
}: {
  vertices: Float32Array;
  color: string;
  opacity: number;
}) {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geo.computeBoundingSphere();
    return geo;
  }, [vertices]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry} renderOrder={30}>
      <lineBasicMaterial color={color} transparent opacity={opacity} depthTest={false} />
    </lineSegments>
  );
}

/** Pitch cut marks and seams, drawn along the tape runs (not along the paths). */
export function CutMarks() {
  const thickness = useProjectStore((state) => state.doc.base.thickness);
  const pitchSetting = useProjectStore((state) => state.doc.tape.cutPitch);
  const plan = usePlanStore((state) => state.plan);
  const show = useUIStore((state) => state.show.cutMarks);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);
  const z = thickness + 0.14;

  const data = useMemo(() => {
    const cuts: number[] = [];
    const seams: number[] = [];
    const pitch = pitchSetting > 0 ? pitchSetting : 25;
    for (const run of plan?.runs ?? []) {
      const points = run.points.map(([x, y]) => ({ x, y }));
      const length = polylineLength(points, run.closed);
      if (length < 1e-6) continue;
      const marks: { at: number; kind: 'cut' | 'seam' }[] = [];
      if (run.closed) {
        const seam = modulo(run.seamOffset, length);
        marks.push({ at: seam, kind: 'seam' });
        for (let k = 1; k * pitch < length - 1e-6; k += 1) {
          marks.push({ at: modulo(seam + k * pitch, length), kind: 'cut' });
        }
      } else {
        for (let at = 0; at <= length + 1e-6; at += pitch) marks.push({ at, kind: 'cut' });
      }
      for (const mark of marks) {
        const hit = pointAlongPolyline(points, mark.at, run.closed);
        if (!hit) continue;
        const length2 = mark.kind === 'seam' ? 3.4 : 2.1;
        const nx = -hit.tangent.y;
        const ny = hit.tangent.x;
        const target = mark.kind === 'seam' ? seams : cuts;
        target.push(
          hit.point.x - nx * length2,
          hit.point.y - ny * length2,
          z,
          hit.point.x + nx * length2,
          hit.point.y + ny * length2,
          z,
        );
      }
    }
    return { cuts: new Float32Array(cuts), seams: new Float32Array(seams) };
  }, [plan, pitchSetting, z]);

  if (!show) return null;
  return (
    <group>
      {data.cuts.length > 0 ? (
        <Segments vertices={data.cuts} color="#f6a623" opacity={0.95 * overlayOpacity} />
      ) : null}
      {data.seams.length > 0 ? (
        <Segments vertices={data.seams} color="#2ee6c5" opacity={0.95 * overlayOpacity} />
      ) : null}
    </group>
  );
}
