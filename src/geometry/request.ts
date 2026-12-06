import type { ProjectDoc } from '../types/project';
import { flattenSubpath } from '../path/segments';
import { computeHoles } from '../path/strip';
import type { BuildPath, BuildRequest } from './types';

export function createBuildRequest(doc: ProjectDoc, tolerance = 0.03): BuildRequest {
  const paths: BuildPath[] = doc.subpaths
    .map((subpath) => {
      const flat = flattenSubpath(subpath, tolerance);
      let points: [number, number][] = flat.points.map((p) => [p.x, p.y]);
      if (subpath.closed && points.length > 1) {
        const first = points[0];
        const last = points[points.length - 1];
        if (Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6) {
          points = points.slice(0, -1);
        }
      }
      return { id: subpath.id, closed: subpath.closed, points };
    })
    .filter((path) => path.points.length >= 2);
  return {
    workArea: doc.workArea,
    base: doc.base,
    tape: doc.tape,
    frame: doc.frame,
    paths,
    holes: computeHoles(doc),
  };
}

export function geometryRequestKey(request: BuildRequest): string {
  return JSON.stringify(request);
}
