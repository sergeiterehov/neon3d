import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { computeStripMetrics } from '../path/strip';
import { isOutlinePath } from '../path/route';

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

export function CutMarks() {
  const doc = useProjectStore((state) => state.doc);
  const show = useUIStore((state) => state.show.cutMarks);
  const overlayOpacity = useUIStore((state) => state.overlayOpacity);
  const z = doc.base.thickness + 0.14;

  const data = useMemo(() => {
    const cuts: number[] = [];
    const seams: number[] = [];
    for (const subpath of doc.subpaths) {
      // Outline routing has no pitch: the cut positions come from the run ends.
      if (subpath.kind === 'construction' || isOutlinePath(doc, subpath)) continue;
      const metrics = computeStripMetrics(
        subpath,
        doc.tape.cutPitch,
        subpath.seamOffset,
        doc.tape.cutTolerance,
      );
      for (const mark of metrics.marks) {
        const nx = -mark.tangent.y;
        const ny = mark.tangent.x;
        const len = mark.kind === 'seam' ? 3.4 : 2.1;
        const target = mark.kind === 'seam' ? seams : cuts;
        target.push(
          mark.point.x - nx * len,
          mark.point.y - ny * len,
          z,
          mark.point.x + nx * len,
          mark.point.y + ny * len,
          z,
        );
      }
    }
    return { cuts: new Float32Array(cuts), seams: new Float32Array(seams) };
  }, [doc, z]);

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
