import * as THREE from 'three';
import type { FacePoly } from '../geometry/clipper';
import type { Vec2 } from '../types/project';

type Point3 = [number, number, number];

function signedArea(points: Vec2[]): number {
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function oriented(points: Vec2[], clockwise: boolean): Vec2[] {
  const area = signedArea(points);
  return (area < 0) === clockwise ? points : [...points].reverse();
}

export function ringsOf(faces: FacePoly[]): Vec2[][] {
  const rings: Vec2[][] = [];
  for (const face of faces) {
    if (face.outer.length >= 3) rings.push(face.outer);
    for (const hole of face.holes) if (hole.length >= 3) rings.push(hole);
  }
  return rings;
}

/** Each ring as one closed polyline, so a dashed line keeps an even pattern. */
export function ringPolylines(rings: Vec2[][], z: number): Point3[][] {
  return rings
    .filter((ring) => ring.length >= 2)
    .map((ring) => {
      const points: Point3[] = ring.map((point) => [point.x, point.y, z]);
      points.push([ring[0].x, ring[0].y, z]);
      return points;
    });
}

export function ringSegments(rings: Vec2[][], z: number): Point3[] {
  const points: Point3[] = [];
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const a = ring[index];
      const b = ring[(index + 1) % ring.length];
      points.push([a.x, a.y, z], [b.x, b.y, z]);
    }
  }
  return points;
}

function shapesOf(faces: FacePoly[]): THREE.Shape[] {
  const shapes: THREE.Shape[] = [];
  for (const face of faces) {
    if (face.outer.length < 3) continue;
    const shape = new THREE.Shape(
      oriented(face.outer, false).map((point) => new THREE.Vector2(point.x, point.y)),
    );
    for (const hole of face.holes) {
      if (hole.length < 3) continue;
      shape.holes.push(
        new THREE.Path(
          oriented(hole, true).map((point) => new THREE.Vector2(point.x, point.y)),
        ),
      );
    }
    shapes.push(shape);
  }
  return shapes;
}

export function shapesGeometry(
  faces: FacePoly[],
  z: number,
): THREE.BufferGeometry | null {
  const shapes = shapesOf(faces);
  if (!shapes.length) return null;
  const geometry = new THREE.ShapeGeometry(shapes);
  geometry.translate(0, 0, z);
  return geometry;
}

/** Flat faces extruded upwards from `z` by `height`, used for the tape body. */
export function extrudedGeometry(
  faces: FacePoly[],
  z: number,
  height: number,
): THREE.BufferGeometry | null {
  const shapes = shapesOf(faces);
  if (!shapes.length || height <= 0) return null;
  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 4,
  });
  geometry.translate(0, 0, z);
  return geometry;
}
