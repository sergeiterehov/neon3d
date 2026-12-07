import { describe, expect, it } from 'vitest';
import { mergeBinaryStl } from '../geometry/stl';

const triangle = (z: number) => ({
  vertices: [0, 0, z, 10, 0, z, 0, 10, z],
  triangles: [0, 1, 2],
});

async function parseStl(blob: Blob) {
  const buffer = await blob.arrayBuffer();
  const view = new DataView(buffer);
  return {
    size: buffer.byteLength,
    count: view.getUint32(80, true),
    float: (offset: number) => view.getFloat32(offset, true),
  };
}

describe('mergeBinaryStl', () => {
  it('writes one binary STL with every triangle', async () => {
    const stl = await parseStl(mergeBinaryStl([triangle(0), triangle(5)]));
    expect(stl.count).toBe(2);
    expect(stl.size).toBe(84 + 2 * 50);
    expect([stl.float(84), stl.float(88), stl.float(92)]).toEqual([0, 0, 1]);
  });

  it('keeps the coordinates of each source mesh', async () => {
    const stl = await parseStl(mergeBinaryStl([triangle(0), triangle(5)]));
    const second = 84 + 50;
    expect([stl.float(second + 12), stl.float(second + 16), stl.float(second + 20)]).toEqual([
      0, 0, 5,
    ]);
  });

  it('handles an empty list', async () => {
    const stl = await parseStl(mergeBinaryStl([]));
    expect(stl.count).toBe(0);
    expect(stl.size).toBe(84);
  });
});
