/// <reference lib="webworker" />

import {
  basicFaceExtrusion,
  exportSTEP,
  makeCylinder,
  makeFace,
  makePolygon,
  setOC,
  Vector,
  type Face,
  type Shape3D,
} from 'replicad';
import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import type { BuildWarning, MeshData, ModelStats } from '../types/project';
import type { BuildRequest, WorkerRequest, WorkerResponse } from './types';
import {
  areaOfFaces,
  differenceFaces,
  facesToRings,
  insetFaces,
  outsetFaces,
  ringPointAt,
  roundedRectRing,
  strokePath,
  unionRings,
  type FacePoly,
} from './clipper';

const scope = self as unknown as DedicatedWorkerGlobalScope;

let initPromise: Promise<void> | null = null;
let cachedBase: Shape3D | null = null;
let cachedFrame: Shape3D | null = null;

function post(message: WorkerResponse, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) scope.postMessage(message, transfer);
  else scope.postMessage(message);
}

async function initOCCT(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const OC = await opencascade({ locateFile: () => wasmUrl });
      setOC(OC);
      post({ type: 'ready' });
    })();
  }
  return initPromise;
}

function faceToShape(facePoly: FacePoly): Face | null {
  if (facePoly.outer.length < 3) return null;
  const outer = makePolygon(facePoly.outer.map((p) => [p.x, p.y] as [number, number]));
  const holes = facePoly.holes
    .filter((hole) => hole.length >= 3)
    .map((hole) => makePolygon(hole.map((p) => [p.x, p.y] as [number, number])).outerWire());
  if (holes.length === 0) return outer;
  try {
    return makeFace(outer.outerWire(), holes);
  } catch {
    return outer;
  }
}

function fuseShapes(shapes: Shape3D[], warnings: BuildWarning[]): Shape3D | null {
  const valid = shapes.filter(Boolean);
  if (valid.length === 0) return null;
  let result = valid[0];
  for (let i = 1; i < valid.length; i += 1) {
    try {
      result = result.fuse(valid[i]);
    } catch (error) {
      warnings.push({
        code: 'buildFailed',
        severity: 'warning',
        message: `Could not fuse two base pieces: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }
  return result;
}

function extrudeFaces(
  faces: FacePoly[],
  height: number,
  z0: number,
  warnings: BuildWarning[],
): Shape3D | null {
  if (faces.length === 0 || height <= 0) return null;
  const solids: Shape3D[] = [];
  for (const poly of faces) {
    try {
      const face = faceToShape(poly);
      if (face) solids.push(basicFaceExtrusion(face, new Vector([0, 0, height])));
    } catch (error) {
      warnings.push({
        code: 'buildFailed',
        severity: 'warning',
        message: `Invalid base contour was skipped: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }
  const fused = fuseShapes(solids, warnings);
  return fused ? fused.translate(0, 0, z0) : null;
}

function safeCut(
  shape: Shape3D,
  tool: Shape3D | null,
  warnings: BuildWarning[],
  label: string,
): Shape3D {
  if (!tool) return shape;
  try {
    return shape.cut(tool);
  } catch (error) {
    warnings.push({
      code: 'buildFailed',
      severity: 'warning',
      message: `Could not cut ${label}: ${error instanceof Error ? error.message : String(error)}`,
    });
    return shape;
  }
}

function shapeBounds(shape: Shape3D | null): { min: [number, number, number]; max: [number, number, number] } | null {
  if (!shape) return null;
  try {
    const [min, max] = shape.boundingBox.bounds;
    return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
  } catch {
    return null;
  }
}

function mergeBounds(
  a: { min: [number, number, number]; max: [number, number, number] } | null,
  b: { min: [number, number, number]; max: [number, number, number] } | null,
): { min: [number, number, number]; max: [number, number, number] } {
  if (!a) return b ?? { min: [0, 0, 0], max: [0, 0, 0] };
  if (!b) return a;
  return {
    min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
    max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
  };
}

function meshShape(shape: Shape3D | null, tolerance: number): MeshData | undefined {
  if (!shape) return undefined;
  try {
    const mesh = shape.mesh({ tolerance, angularTolerance: 0.25 });
    let edges: Float32Array | undefined;
    try {
      const edgeMesh = shape.meshEdges({ tolerance });
      edges = new Float32Array(edgeMesh.lines);
    } catch {
      edges = undefined;
    }
    return {
      positions: new Float32Array(mesh.vertices),
      normals: new Float32Array(mesh.normals),
      indices: new Uint32Array(mesh.triangles),
      edges,
    };
  } catch {
    return undefined;
  }
}

function meshVolume(mesh: MeshData | undefined): number {
  if (!mesh) return 0;
  const positions = mesh.positions;
  const indices = mesh.indices;
  let volume = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ax = positions[a];
    const ay = positions[a + 1];
    const az = positions[a + 2];
    const bx = positions[b];
    const by = positions[b + 1];
    const bz = positions[b + 2];
    const cx = positions[c];
    const cy = positions[c + 1];
    const cz = positions[c + 2];
    volume +=
      ax * (by * cz - bz * cy) -
      ay * (bx * cz - bz * cx) +
      az * (bx * cy - by * cx);
  }
  return Math.abs(volume / 6);
}

function buildBaseFaces(request: BuildRequest, warnings: BuildWarning[]): FacePoly[] {
  const { base, workArea, paths } = request;
  if (base.method === 'rect') {
    const width = base.followWorkArea ? workArea.width : base.rectWidth;
    const height = base.followWorkArea ? workArea.height : base.rectHeight;
    return unionRings([roundedRectRing(width, height, base.rectRadius)]);
  }
  if (base.method === 'stroke') {
    const bands: FacePoly[] = [];
    for (const path of paths) {
      if (path.points.length < 2) continue;
      bands.push(
        ...strokePath(
          path.points.map(([x, y]) => ({ x, y })),
          base.strokeWidth,
          path.closed,
          'round',
        ),
      );
    }
    return unionRings(facesToRings(bands));
  }
  // contour: fill closed paths and grow outwards
  const closed = paths.filter((p) => p.closed);
  if (closed.length < paths.length) {
    warnings.push({
      code: 'openContourIgnored',
      severity: 'warning',
      message: 'Contour base mode ignores open subpaths',
    });
  }
  if (closed.length === 0) return [];
  const filled = unionRings(closed.map((p) => p.points.map(([x, y]) => ({ x, y }))));
  return base.contourOffset > 0 ? outsetFaces(filled, base.contourOffset) : filled;
}

function build(request: BuildRequest): {
  base: Shape3D;
  frame: Shape3D | null;
  stats: ModelStats;
  warnings: BuildWarning[];
  meshes: { base: MeshData | undefined; frame: MeshData | undefined };
} {
  const started = performance.now();
  const warnings: BuildWarning[] = [];
  const { base, frame, tape, paths, holes } = request;

  const baseFaces = buildBaseFaces(request, warnings);
  if (baseFaces.length === 0) {
    throw new Error('Base area is empty. Check the base method and the path.');
  }

  let baseShape = extrudeFaces(baseFaces, base.thickness, 0, warnings);
  if (!baseShape) throw new Error('Could not extrude the base area');

  const frameEnabled = frame.enabled;
  const grooveWidth = frame.thickness + frame.glueGap * 2;
  if (frameEnabled && frame.lapDepth > 0 && frame.thickness > 0) {
    const outer = insetFaces(baseFaces, frame.edgeLip);
    const inner = insetFaces(baseFaces, frame.edgeLip + grooveWidth);
    const grooveFaces = differenceFaces(outer, inner);
    const grooveTool = extrudeFaces(grooveFaces, frame.lapDepth, 0, warnings);
    baseShape = safeCut(baseShape, grooveTool, warnings, 'the frame groove');
  }

  const channelWidth =
    base.channelWidthMode === 'auto'
      ? tape.width + tape.channelClearance * 2
      : base.channelWidth;
  const channelFaces: FacePoly[] = [];
  for (const path of paths) {
    if (path.points.length < 2) continue;
    channelFaces.push(
      ...strokePath(
        path.points.map(([x, y]) => ({ x, y })),
        channelWidth,
        path.closed,
        'butt',
      ),
    );
  }
  let channelTool: Shape3D | null = null;
  if (channelFaces.length > 0) {
    channelTool = extrudeFaces(
      unionRings(facesToRings(channelFaces)),
      base.channelDepth + 0.2,
      base.thickness - base.channelDepth - 0.1,
      warnings,
    );
    baseShape = safeCut(baseShape, channelTool, warnings, 'the LED channel');
  }

  let holeTool: Shape3D | null = null;
  if (holes.length > 0 && tape.holeDiameter > 0) {
    const cylinders: Shape3D[] = [];
    for (const hole of holes) {
      try {
        cylinders.push(
          makeCylinder(tape.holeDiameter / 2, base.thickness + 1, [hole.x, hole.y, -0.5]),
        );
      } catch {
        // skip invalid holes
      }
    }
    holeTool = fuseShapes(cylinders, warnings);
    baseShape = safeCut(baseShape, holeTool, warnings, 'the wire holes');
  }

  let frameShape: Shape3D | null = null;
  if (frameEnabled && frame.thickness > 0) {
    const outer = insetFaces(baseFaces, frame.edgeLip + frame.glueGap);
    const inner = insetFaces(baseFaces, frame.edgeLip + frame.glueGap + frame.thickness);
    const frameFaces = differenceFaces(outer, inner);
    if (frameFaces.length > 0) {
      frameShape = extrudeFaces(
        frameFaces,
        frame.lapDepth + frame.depth,
        -frame.depth,
        warnings,
      );
      if (frameShape) {
        frameShape = safeCut(frameShape, channelTool, warnings, 'the channel notch in the frame');
        frameShape = safeCut(frameShape, holeTool, warnings, 'the wire holes in the frame');
        if (frame.cableHoleEnabled && frame.cableHoleDiameter > 0) {
          const outerRings = baseFaces
            .map((f) => f.outer)
            .filter((ring) => ring.length > 2)
            .sort((a, b) => Math.abs(areaOfFaces([{ outer: a, holes: [] }])) - Math.abs(areaOfFaces([{ outer: b, holes: [] }])));
          const largest = outerRings[outerRings.length - 1];
          if (largest) {
            try {
              const at = ringPointAt(largest, frame.cableHolePosition * perimeter(largest));
              const start = {
                x: at.point.x + at.inward.x * (frame.edgeLip + frame.glueGap - 0.2),
                y: at.point.y + at.inward.y * (frame.edgeLip + frame.glueGap - 0.2),
              };
              const cable = makeCylinder(
                frame.cableHoleDiameter / 2,
                frame.thickness + 0.6,
                [start.x, start.y, -frame.depth / 2],
                [at.inward.x, at.inward.y, 0],
              );
              frameShape = safeCut(frameShape, cable, warnings, 'the cable entry');
            } catch (error) {
              warnings.push({
                code: 'buildFailed',
                severity: 'warning',
                message: `Could not add the cable entry: ${error instanceof Error ? error.message : String(error)}`,
              });
            }
          }
        }
      }
    } else {
      warnings.push({
        code: 'cavitySmall',
        severity: 'warning',
        message: 'Frame ring is empty: the base is too narrow for the selected wall thickness',
      });
    }
  }

  const baseArea = areaOfFaces(baseFaces);
  const innerFaces = frameEnabled
    ? insetFaces(baseFaces, frame.edgeLip + frame.glueGap + frame.thickness)
    : [];
  const innerArea = innerFaces.length > 0 ? areaOfFaces(innerFaces) : 0;
  const baseMesh = meshShape(baseShape, 0.08);
  const frameMesh = meshShape(frameShape, 0.08);
  const triangles =
    (baseMesh ? baseMesh.indices.length / 3 : 0) + (frameMesh ? frameMesh.indices.length / 3 : 0);
  const bbox = mergeBounds(shapeBounds(baseShape), shapeBounds(frameShape));
  const stats: ModelStats = {
    baseVolume: meshVolume(baseMesh),
    frameVolume: meshVolume(frameMesh),
    baseArea,
    innerArea,
    cavityVolume: innerArea * frame.depth,
    bbox,
    triangles,
    buildMs: performance.now() - started,
  };

  return { base: baseShape, frame: frameShape, stats, warnings, meshes: { base: baseMesh, frame: frameMesh } };
}

function perimeter(ring: { x: number; y: number }[]): number {
  let total = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    await initOCCT();
  } catch (error) {
    if (message.type === 'build') {
      post({
        type: 'build-error',
        requestId: message.requestId,
        message: `OCCT initialization failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
    return;
  }
  if (message.type === 'init') {
    post({ type: 'ready' });
    return;
  }
  if (message.type === 'build') {
    try {
      const result = build(message.request);
      const transfer: Transferable[] = [];
      if (result.meshes.base) {
        transfer.push(
          result.meshes.base.positions.buffer,
          result.meshes.base.normals.buffer,
          result.meshes.base.indices.buffer,
        );
        if (result.meshes.base.edges) transfer.push(result.meshes.base.edges.buffer);
      }
      if (result.meshes.frame) {
        transfer.push(
          result.meshes.frame.positions.buffer,
          result.meshes.frame.normals.buffer,
          result.meshes.frame.indices.buffer,
        );
        if (result.meshes.frame.edges) transfer.push(result.meshes.frame.edges.buffer);
      }
      const oldBase = cachedBase;
      const oldFrame = cachedFrame;
      cachedBase = result.base;
      cachedFrame = result.frame;
      try {
        oldBase?.delete();
        oldFrame?.delete();
      } catch {
        // ignore OCCT cleanup errors
      }
      post(
        {
          type: 'build-result',
          requestId: message.requestId,
          payload: {
            base: result.meshes.base,
            frame: result.meshes.frame,
            stats: result.stats,
            warnings: result.warnings,
          },
        },
        transfer,
      );
    } catch (error) {
      post({
        type: 'build-error',
        requestId: message.requestId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }
  if (message.type === 'export') {
    try {
      if (!cachedBase) throw new Error('Model is not built yet');
      const shapes: Shape3D[] = [];
      if (message.part === 'base' || message.part === 'assembly') shapes.push(cachedBase);
      if ((message.part === 'frame' || message.part === 'assembly') && cachedFrame) shapes.push(cachedFrame);
      if (shapes.length === 0) throw new Error('Nothing to export');
      let blob: Blob;
      if (message.format === 'step') {
        blob = exportSTEP(
          shapes.map((shape, index) => ({
            shape,
            name: index === 0 ? 'base' : 'frame',
            color: index === 0 ? '#8aa0b8' : '#c9a35b',
          })),
          { unit: 'MM' },
        );
      } else {
        if (message.part === 'assembly') throw new Error('STL export is per part');
        blob = shapes[0].blobSTL({ binary: true, tolerance: message.tolerance ?? 0.05, angularTolerance: 0.15 });
      }
      const buffer = await blob.arrayBuffer();
      post({ type: 'export-result', requestId: message.requestId, buffer }, [buffer]);
    } catch (error) {
      post({
        type: 'export-error',
        requestId: message.requestId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
};

export {};
