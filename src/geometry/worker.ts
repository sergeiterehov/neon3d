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
import type { BuildWarning, MeshData, ModelStats, ProjectDoc, Vec2 } from '../types/project';
import type {
  BuildRequest,
  BuildStage,
  JointPartPayload,
  PiecePayload,
  WorkerRequest,
  WorkerResponse,
} from './types';
import { pointInPolygon, type JointPlacement } from './cuts';
import { buildBaseFaces, buildChannelFaces, channelWidthFor } from './baseArea';
import { createPlan, type PlanPayload } from './plan';
import { createBuildRequest } from './request';
import { mergeBinaryStl } from './stl';
import {
  areaOfFaces,
  differenceFaces,
  facesToRings,
  insetFaces,
  intersectFaces,
  outsetFaces,
  ringPointAt,
  unionRings,
  type FacePoly,
} from './clipper';

const scope = self as unknown as DedicatedWorkerGlobalScope;

let initPromise: Promise<void> | null = null;
let cachedBase: Shape3D | null = null;
let cachedFrame: Shape3D | null = null;
let cachedPieces = new Map<string, { base?: Shape3D; frame?: Shape3D }>();
let cachedPlates = new Map<string, Shape3D>();

function addMeshTransfers(mesh: MeshData | undefined, transfer: Transferable[]): void {
  if (!mesh) return;
  transfer.push(mesh.positions.buffer, mesh.normals.buffer, mesh.indices.buffer);
  if (mesh.edges) transfer.push(mesh.edges.buffer);
}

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

function meshShapes(
  shapes: Shape3D[],
  tolerance: number,
): { vertices: number[]; triangles: number[] }[] {
  const meshes: { vertices: number[]; triangles: number[] }[] = [];
  for (const shape of shapes) {
    try {
      const mesh = shape.mesh({ tolerance, angularTolerance: 0.25 });
      meshes.push({ vertices: mesh.vertices, triangles: mesh.triangles });
    } catch {
      // skip shapes that cannot be meshed
    }
  }
  return meshes;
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

function cellPrism(polygon: Vec2[], z0: number, height: number): Shape3D | null {
  if (polygon.length < 3) return null;
  try {
    const face = makePolygon(polygon.map((point) => [point.x, point.y] as [number, number]));
    return basicFaceExtrusion(face, new Vector([0, 0, height])).translate(0, 0, z0);
  } catch {
    return null;
  }
}

function plateOutline(joint: JointPlacement): [number, number][] {
  const cos = Math.cos(joint.angle);
  const sin = Math.sin(joint.angle);
  const halfLength = joint.length / 2;
  const halfWidth = joint.width / 2;
  return [
    [-halfLength, -halfWidth],
    [halfLength, -halfWidth],
    [halfLength, halfWidth],
    [-halfLength, halfWidth],
  ].map(([u, v]) => [
    joint.center.x + cos * u - sin * v,
    joint.center.y + sin * u + cos * v,
  ]);
}

function buildPlateShape(joint: JointPlacement, warnings: BuildWarning[]): Shape3D | null {
  const settings = joint.settings;
  try {
    const face = makePolygon(plateOutline(joint));
    let plate: Shape3D | null = basicFaceExtrusion(
      face,
      new Vector([0, 0, settings.plateThickness]),
    ).translate(0, 0, -settings.plateThickness);
    if (joint.mode === 'pins') {
      const pins: Shape3D[] = [];
      for (const point of joint.points) {
        pins.push(
          makeCylinder(
            Math.max(0.4, settings.pinDiameter / 2),
            Math.max(0.5, settings.pinDepth - 0.2),
            [point.x, point.y, 0],
          ),
        );
      }
      plate = fuseShapes([plate, ...pins], warnings);
    } else {
      const tools: Shape3D[] = [];
      for (const point of joint.points) {
        tools.push(
          makeCylinder(
            Math.max(0.8, (settings.screwDiameter + settings.clearance) / 2),
            settings.plateThickness + 1,
            [point.x, point.y, -settings.plateThickness - 0.5],
          ),
        );
        tools.push(
          makeCylinder(
            Math.max(1.6, settings.screwDiameter / 2 + 1.5),
            1.7,
            [point.x, point.y, -settings.plateThickness - 0.1],
          ),
        );
      }
      const tool = fuseShapes(tools, warnings);
      plate = safeCut(plate, tool, warnings, 'the screw holes in the plate');
    }
    return plate;
  } catch (error) {
    warnings.push({
      code: 'buildFailed',
      severity: 'warning',
      message: `Could not build the joint plate: ${error instanceof Error ? error.message : String(error)}`,
    });
    return null;
  }
}

function applyDovetail(
  shape: Shape3D,
  polygon: Vec2[],
  cell: Vec2[],
  clearance: number,
  thickness: number,
  warnings: BuildWarning[],
  gap = 0,
): Shape3D {
  const p0 = polygon[0];
  const p1 = polygon[1];
  // A chamfered tab is a hexagon: the tip edge is the pair just after the first flank.
  const tipIndex = polygon.length >= 6 ? 3 : 2;
  const p2 = polygon[tipIndex];
  const p3 = polygon[tipIndex + 1];
  if (!p0 || !p1 || !p2 || !p3) return shape;
  const root = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
  const tip = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
  const dx = tip.x - root.x;
  const dy = tip.y - root.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const male = pointInPolygon({ x: root.x - ux * 2, y: root.y - uy * 2 }, cell);
  const female = pointInPolygon({ x: tip.x + ux * 1.5, y: tip.y + uy * 1.5 }, cell);
  if (male) {
    // The piece steps back from the cut plane by the glue gap, so the tab root has to
    // reach back across it to stay attached. The root flares out at 45° on both sides:
    // a straight extension would leave a knife-thin wedge where the flank leaves the
    // kerf face.
    const back = gap + 0.5;
    const ex = p1.x - p0.x;
    const ey = p1.y - p0.y;
    const edge = Math.hypot(ex, ey) || 1;
    const fx = (ex / edge) * back;
    const fy = (ey / edge) * back;
    const tabPolygon = [
      p0,
      { x: p0.x - ux * back - fx, y: p0.y - uy * back - fy },
      { x: p1.x - ux * back + fx, y: p1.y - uy * back + fy },
      ...polygon.slice(1),
    ];
    const tab = cellPrism(tabPolygon, 0, thickness);
    if (!tab) return shape;
    try {
      return shape.fuse(tab);
    } catch (error) {
      warnings.push({
        code: 'buildFailed',
        severity: 'warning',
        message: `Could not add the dovetail: ${error instanceof Error ? error.message : String(error)}`,
      });
      return shape;
    }
  }
  if (!female) {
    const overlap = intersectFaces([{ outer: polygon, holes: [] }], [{ outer: cell, holes: [] }]);
    if (Math.abs(areaOfFaces(overlap)) < 0.1) return shape;
  }
  const grown = outsetFaces([{ outer: polygon, holes: [] }], clearance);
  const cutter = extrudeFaces(grown, thickness + 1, -0.5, warnings);
  return safeCut(shape, cutter, warnings, 'the dovetail slot');
}

function frameCutSlab(
  segment: { a: Vec2; b: Vec2 },
  kerf: number,
  z0: number,
  height: number,
  warnings: BuildWarning[],
): Shape3D | null {
  const dx = segment.b.x - segment.a.x;
  const dy = segment.b.y - segment.a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.5) return null;
  const nx = (-dy / length) * (kerf / 2);
  const ny = (dx / length) * (kerf / 2);
  const polygon = [
    { x: segment.a.x + nx, y: segment.a.y + ny },
    { x: segment.b.x + nx, y: segment.b.y + ny },
    { x: segment.b.x - nx, y: segment.b.y - ny },
    { x: segment.a.x - nx, y: segment.a.y - ny },
  ];
  return extrudeFaces([{ outer: polygon, holes: [] }], height, z0, warnings);
}

type BuildProgress = (
  stage: BuildStage,
  meshes: { base?: MeshData; frame?: MeshData },
  percent: number,
) => void;

function build(request: BuildRequest, onProgress?: BuildProgress): {
  base: Shape3D;
  frame: Shape3D | null;
  stats: ModelStats;
  warnings: BuildWarning[];
  meshes: { base: MeshData | undefined; frame: MeshData | undefined };
  pieces: PiecePayload[];
  pieceShapes: Map<string, { base?: Shape3D; frame?: Shape3D }>;
  plateShapes: { id: string; cutId: string; shape: Shape3D }[];
} {
  const started = performance.now();
  const warnings: BuildWarning[] = [];
  const { base, frame, tape, paths, holes } = request;

  const baseFaces = buildBaseFaces(request);
  if (baseFaces.length === 0) {
    throw new Error('Base area is empty. Check the base method and the path.');
  }

  let baseShape = extrudeFaces(baseFaces, base.thickness, 0, warnings);
  if (!baseShape) throw new Error('Could not extrude the base area');
  onProgress?.('outline', { base: meshShape(baseShape, 0.2) }, 0.15);

  const frameEnabled = frame.enabled;
  const grooveWidth = frame.thickness + frame.glueGap * 2;
  if (frameEnabled && frame.lapDepth > 0 && frame.thickness > 0) {
    const outer = insetFaces(baseFaces, frame.edgeLip);
    const inner = insetFaces(baseFaces, frame.edgeLip + grooveWidth);
    const grooveFaces = differenceFaces(outer, inner);
    const grooveTool = extrudeFaces(grooveFaces, frame.lapDepth, 0, warnings);
    baseShape = safeCut(baseShape, grooveTool, warnings, 'the frame groove');
  }
  onProgress?.('frame-groove', {}, 0.25);

  const channelWidth = channelWidthFor(base, tape);
  const channelFaces = request.channelFaces ?? buildChannelFaces(paths, channelWidth);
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
  onProgress?.('channel', {}, 0.4);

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
  onProgress?.('holes', {}, 0.5);

  onProgress?.('base', { base: meshShape(baseShape, 0.15) }, 0.65);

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

  onProgress?.('frame', frameShape ? { frame: meshShape(frameShape, 0.18) } : {}, 0.8);

  const cutPlan = request.cutPlan;
  if (cutPlan && cutPlan.gap > 0.001) {
    // Glue gap: every piece steps back half of the gap from the cut plane, so the two
    // pieces of a seam never butt against each other and the joint has room for glue.
    const slabs = cutPlan.extents
      .map((extent) => frameCutSlab(extent, cutPlan.gap, -1, base.thickness + 2, warnings))
      .filter((shape): shape is Shape3D => !!shape);
    const gapTool = fuseShapes(slabs, warnings);
    if (gapTool) {
      baseShape = safeCut(baseShape, gapTool, warnings, 'the cut gap');
      // A frame kept whole across the seam (frame-bridge) must not be split by it.
      if (frameShape && !cutPlan.frameBridge) {
        frameShape = safeCut(frameShape, gapTool, warnings, 'the cut gap in the frame');
      }
    }
  }
  const pieces: PiecePayload[] = [];
  const pieceShapes = new Map<string, { base?: Shape3D; frame?: Shape3D }>();
  const plateShapes: { id: string; cutId: string; shape: Shape3D }[] = [];
  if (cutPlan) {
    const jointHoles: Shape3D[] = [];
    for (const joint of cutPlan.joints) {
      const settings = joint.settings;
      for (const point of joint.points) {
        try {
          if (joint.mode === 'pins') {
            jointHoles.push(
              makeCylinder(
                Math.max(0.8, (settings.pinDiameter + settings.clearance) / 2),
                settings.pinDepth + 0.4,
                [point.x, point.y, -0.5],
              ),
            );
          } else {
            jointHoles.push(
              makeCylinder(
                Math.max(0.8, settings.screwPilot / 2),
                settings.screwPilotDepth + 0.4,
                [point.x, point.y, -0.5],
              ),
            );
          }
        } catch {
          // ignore invalid joint points
        }
      }
    }
    const jointHoleTool = fuseShapes(jointHoles, warnings);
    baseShape = safeCut(baseShape, jointHoleTool, warnings, 'the joint holes');

    for (const joint of cutPlan.joints) {
      const shape = buildPlateShape(joint, warnings);
      if (shape) {
        plateShapes.push({ id: `plate-${joint.cutId}-${joint.seam}`, cutId: joint.cutId, shape });
      }
    }

    const frameParts: { id: string; label: string; shape: Shape3D }[] = [];
    const useFrameParts =
      cutPlan.frameBridge && !!frameShape && cutPlan.frameCuts.length > 0;
    if (useFrameParts && frameShape) {
      const slabs = cutPlan.frameCuts
        .map((segment) =>
          frameCutSlab(
            segment,
            0.35,
            -frame.depth - 1,
            frame.depth + frame.lapDepth + 2,
            warnings,
          ),
        )
        .filter((shape): shape is Shape3D => !!shape);
      const frameTool = fuseShapes(slabs, warnings);
      const splitFrame = frameTool
        ? safeCut(frameShape, frameTool, warnings, 'the frame bridge cuts')
        : frameShape;
      const parts = splitFrame.solids
        .map((solid) => ({ solid, bbox: shapeBounds(solid) }))
        .filter((part) => part.bbox)
        .sort(
          (a, b) =>
            (a.bbox?.min[0] ?? 0) - (b.bbox?.min[0] ?? 0) ||
            (a.bbox?.min[1] ?? 0) - (b.bbox?.min[1] ?? 0),
        );
      parts.forEach((part, index) => {
        frameParts.push({ id: `frame-part-${index + 1}`, label: `F${index + 1}`, shape: part.solid });
      });
    }

    const z0 = -frame.depth - 2;
    const height = base.thickness + frame.depth + 4;
    for (const cell of cutPlan.cells) {
      const prism = cellPrism(cell.polygon, z0, height);
      if (!prism) continue;
      let basePiece: Shape3D | null = null;
      let framePiece: Shape3D | null = null;
      try {
        basePiece = baseShape.intersect(prism);
      } catch (error) {
        warnings.push({
          code: 'buildFailed',
          severity: 'warning',
          message: `Could not split base piece ${cell.label}: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
      if (basePiece) {
        for (const dovetail of cutPlan.dovetails) {
          basePiece = applyDovetail(
            basePiece,
            dovetail.polygon,
            cell.polygon,
            dovetail.clearance,
            base.thickness,
            warnings,
            cutPlan.gap,
          );
        }
      }
      if (frameShape && !useFrameParts) {
        try {
          framePiece = frameShape.intersect(prism);
        } catch (error) {
          warnings.push({
            code: 'buildFailed',
            severity: 'warning',
            message: `Could not split frame piece ${cell.label}: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      }
      const baseMesh = basePiece ? meshShape(basePiece, 0.08) : undefined;
      const frameMesh = framePiece ? meshShape(framePiece, 0.08) : undefined;
      const baseOut = baseMesh && baseMesh.indices.length > 0 ? baseMesh : undefined;
      const frameOut = frameMesh && frameMesh.indices.length > 0 ? frameMesh : undefined;
      if (!baseOut && !frameOut) continue;
      pieces.push({
        id: cell.id,
        label: cell.label,
        base: baseOut,
        frame: frameOut,
        bbox: mergeBounds(shapeBounds(basePiece), shapeBounds(framePiece)),
      });
      pieceShapes.set(cell.id, {
        base: basePiece ?? undefined,
        frame: framePiece ?? undefined,
      });
    }

    for (const part of frameParts) {
      const mesh = meshShape(part.shape, 0.08);
      if (!mesh || mesh.indices.length === 0) continue;
      pieces.push({
        id: part.id,
        label: part.label,
        frame: mesh,
        bbox: shapeBounds(part.shape),
      });
      pieceShapes.set(part.id, { frame: part.shape });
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

  return {
    base: baseShape,
    frame: frameShape,
    stats,
    warnings,
    meshes: { base: baseMesh, frame: frameMesh },
    pieces,
    pieceShapes,
    plateShapes,
  };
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

let planCache: { revision: number; request: BuildRequest; plan: PlanPayload } | null = null;

function planFor(doc: ProjectDoc, revision: number) {
  if (planCache && planCache.revision === revision) return planCache;
  const request = createBuildRequest(doc);
  const plan = createPlan(doc, revision, request);
  planCache = { revision, request, plan };
  return planCache;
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
  if (message.type === 'plan') {
    try {
      const cached = planFor(message.doc, message.revision);
      post({ type: 'plan-result', requestId: message.requestId, payload: cached.plan });
    } catch (error) {
      post({
        type: 'build-error',
        requestId: message.requestId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }
  if (message.type === 'build') {
    try {
      const cached = planFor(message.doc, message.revision);
      const progress = (
        stage: BuildStage,
        meshes: { base?: MeshData; frame?: MeshData },
        percent: number,
      ) => {
        const transfer: Transferable[] = [];
        addMeshTransfers(meshes.base, transfer);
        addMeshTransfers(meshes.frame, transfer);
        post(
          {
            type: 'build-progress',
            requestId: message.requestId,
            revision: message.revision,
            stage,
            percent,
            payload: meshes,
          },
          transfer,
        );
      };
      const result = build(cached.request, progress);
      const jointParts: JointPartPayload[] = [];
      for (const plate of result.plateShapes) {
        const mesh = meshShape(plate.shape, 0.08);
        if (mesh && mesh.indices.length > 0) {
          jointParts.push({
            id: plate.id,
            kind: 'plate',
            cutId: plate.cutId,
            mesh,
            bbox: shapeBounds(plate.shape),
          });
        }
      }
      const transfer: Transferable[] = [];
      addMeshTransfers(result.meshes.base, transfer);
      addMeshTransfers(result.meshes.frame, transfer);
      for (const piece of result.pieces) {
        addMeshTransfers(piece.base, transfer);
        addMeshTransfers(piece.frame, transfer);
      }
      for (const part of jointParts) addMeshTransfers(part.mesh, transfer);

      const oldBase = cachedBase;
      const oldFrame = cachedFrame;
      const oldPieces = cachedPieces;
      const oldPlates = cachedPlates;
      cachedBase = result.base;
      cachedFrame = result.frame;
      cachedPieces = result.pieceShapes;
      cachedPlates = new Map(result.plateShapes.map((plate) => [plate.id, plate.shape]));
      try {
        oldBase?.delete();
        oldFrame?.delete();
        for (const piece of oldPieces.values()) {
          piece.base?.delete();
          piece.frame?.delete();
        }
        for (const plate of oldPlates.values()) plate.delete();
      } catch {
        // ignore OCCT cleanup errors
      }
      post(
        {
          type: 'build-result',
          requestId: message.requestId,
          revision: message.revision,
          payload: {
            base: result.meshes.base,
            frame: result.meshes.frame,
            pieces: result.pieces,
            jointParts,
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
      const entries: { shape: Shape3D; name: string; color: string }[] = [];
      if (message.part === 'base' || message.part === 'assembly') {
        entries.push({ shape: cachedBase, name: 'base', color: '#8aa0b8' });
      }
      if ((message.part === 'frame' || message.part === 'assembly') && cachedFrame) {
        entries.push({ shape: cachedFrame, name: 'frame', color: '#c9a35b' });
      }
      if (message.part === 'cutAssembly') {
        for (const [pieceId, piece] of cachedPieces) {
          if (piece.base) {
            entries.push({
              shape: piece.base,
              name: `piece-${pieceId}-base`,
              color: '#8aa0b8',
            });
          }
          if (piece.frame) {
            entries.push({
              shape: piece.frame,
              name: `piece-${pieceId}-frame`,
              color: '#c9a35b',
            });
          }
        }
        for (const [plateId, shape] of cachedPlates) {
          entries.push({ shape, name: plateId, color: '#d0a15a' });
        }
      }
      if (message.part === 'piece') {
        const piece = cachedPieces.get(message.pieceId ?? '');
        if (!piece) throw new Error('Piece is not built');
        if (message.body) {
          const shape = piece[message.body];
          if (!shape) throw new Error('Piece body is empty');
          entries.push({
            shape,
            name: `piece-${message.pieceId}-${message.body}`,
            color: message.body === 'base' ? '#8aa0b8' : '#c9a35b',
          });
        } else {
          if (piece.base) {
            entries.push({ shape: piece.base, name: `piece-${message.pieceId}-base`, color: '#8aa0b8' });
          }
          if (piece.frame) {
            entries.push({ shape: piece.frame, name: `piece-${message.pieceId}-frame`, color: '#c9a35b' });
          }
        }
      }
      if (message.part === 'plate') {
        const shape = cachedPlates.get(message.pieceId ?? '');
        if (!shape) throw new Error('Plate is not built');
        entries.push({ shape, name: `plate-${message.pieceId}`, color: '#d0a15a' });
      }
      if (entries.length === 0) throw new Error('Nothing to export');
      let blob: Blob;
      if (message.format === 'step') {
        blob = exportSTEP(
          entries.map((entry) => ({
            shape: entry.shape,
            name: entry.name,
            color: entry.color,
          })),
          { unit: 'MM' },
        );
      } else {
        if (message.part === 'assembly') throw new Error('STL export is per part');
        if (message.part === 'cutAssembly') {
          blob = mergeBinaryStl(
            meshShapes(
              entries.map((entry) => entry.shape),
              message.tolerance ?? 0.05,
            ),
          );
        } else {
          if (entries.length !== 1) throw new Error('Choose one piece body for STL');
          blob = entries[0].shape.blobSTL({
            binary: true,
            tolerance: message.tolerance ?? 0.05,
            angularTolerance: 0.15,
          });
        }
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
