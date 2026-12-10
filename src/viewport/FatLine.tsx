import { forwardRef, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { LineProps } from '@react-three/drei';
import {
  Line2,
  LineGeometry,
  LineMaterial,
  LineSegments2,
  LineSegmentsGeometry,
} from 'three-stdlib';

/**
 * Fat line with the same API as drei's `Line`, but the material outlives a change of
 * `points`. drei disposes the material whenever the geometry changes, which forces a
 * shader recompile on every dragged point; here only the geometry is replaced.
 */
export const Line = forwardRef<Line2 | LineSegments2, LineProps>(function Line(
  { points, color = 0xffffff, vertexColors, linewidth, lineWidth, segments, dashed, ...rest },
  ref,
) {
  const size = useThree((state) => state.size);
  const line = useMemo(() => (segments ? new LineSegments2() : new Line2()), [segments]);
  const [material] = useState(() => new LineMaterial());
  const itemSize =
    (vertexColors?.[0] as number[] | undefined)?.length === 4 ? 4 : 3;

  const geometry = useMemo(() => {
    const geom = segments ? new LineSegmentsGeometry() : new LineGeometry();
    const positions: number[][] = points.map((p) => {
      if (Array.isArray(p)) {
        const [x = 0, y = 0, z = 0] = p as (number | undefined)[];
        return [x, y, z];
      }
      const v = p as THREE.Vector3;
      return [v.x, v.y, v.z];
    });
    geom.setPositions(positions.flat());
    if (vertexColors) {
      const colors = vertexColors.map((c) => (c instanceof THREE.Color ? c.toArray() : c));
      geom.setColors(colors.flat(), itemSize);
    }
    return geom;
  }, [points, segments, vertexColors, itemSize]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useLayoutEffect(() => {
    line.computeLineDistances();
  }, [points, line]);

  useLayoutEffect(() => {
    if (dashed) material.defines.USE_DASH = '';
    else delete material.defines.USE_DASH;
    material.needsUpdate = true;
  }, [dashed, material]);

  const tint = vertexColors ? 0xffffff : color;

  return (
    <primitive object={line} ref={ref} {...rest}>
      <primitive object={geometry} attach="geometry" />
      <primitive
        object={material}
        attach="material"
        color={tint}
        vertexColors={Boolean(vertexColors)}
        resolution={[size.width, size.height]}
        linewidth={linewidth ?? lineWidth ?? 1}
        dashed={dashed}
        transparent={itemSize === 4}
        {...rest}
      />
    </primitive>
  );
});
