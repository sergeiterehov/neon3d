export interface StlMeshSource {
  vertices: ArrayLike<number>;
  triangles: ArrayLike<number>;
}

/** Merge triangle meshes into one binary STL, keeping their original positions. */
export function mergeBinaryStl(sources: StlMeshSource[]): Blob {
  let triangleCount = 0;
  for (const source of sources) triangleCount += Math.floor(source.triangles.length / 3);

  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const view = new DataView(buffer);
  view.setUint32(80, triangleCount, true);

  let offset = 84;
  for (const source of sources) {
    const vertices = source.vertices;
    const triangles = source.triangles;
    for (let i = 0; i + 2 < triangles.length; i += 3) {
      const a = triangles[i] * 3;
      const b = triangles[i + 1] * 3;
      const c = triangles[i + 2] * 3;
      const ax = vertices[a];
      const ay = vertices[a + 1];
      const az = vertices[a + 2];
      const bx = vertices[b];
      const by = vertices[b + 1];
      const bz = vertices[b + 2];
      const cx = vertices[c];
      const cy = vertices[c + 1];
      const cz = vertices[c + 2];

      let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const length = Math.hypot(nx, ny, nz) || 1;
      nx /= length;
      ny /= length;
      nz /= length;

      view.setFloat32(offset, nx, true);
      view.setFloat32(offset + 4, ny, true);
      view.setFloat32(offset + 8, nz, true);
      view.setFloat32(offset + 12, ax, true);
      view.setFloat32(offset + 16, ay, true);
      view.setFloat32(offset + 20, az, true);
      view.setFloat32(offset + 24, bx, true);
      view.setFloat32(offset + 28, by, true);
      view.setFloat32(offset + 32, bz, true);
      view.setFloat32(offset + 36, cx, true);
      view.setFloat32(offset + 40, cy, true);
      view.setFloat32(offset + 44, cz, true);
      offset += 48;
      view.setUint16(offset, 0, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'model/stl' });
}
