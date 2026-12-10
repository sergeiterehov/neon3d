export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Corner — sharp, straight segments, no handles.
 * Fillet — sharp join replaced under the hood by a tangent arc of `fillet` radius;
 * the editor still shows a single point.
 * Smooth — tangent handles, the segment bends through the node.
 */
export type NodeKind = 'corner' | 'fillet' | 'smooth';

/**
 * Node of a subpath. Handles are absolute coordinates. A segment between two
 * nodes is a cubic Bezier that uses the outgoing handle of the first node and
 * the incoming handle of the second one. Missing handles mean a straight line.
 */
export interface PathNode extends Vec2 {
  /** Stable id, assigned to nodes that belong to a parametric arc. */
  id?: string;
  in?: Vec2;
  out?: Vec2;
  /** Legacy flag, mirrors `kind === 'smooth'`. */
  smooth?: boolean;
  kind?: NodeKind;
  /** Fillet radius in mm, used when `kind === 'fillet'`. */
  fillet?: number;
}

/**
 * Parametric circular arc stored on a subpath. The nodes between
 * `startNodeId` and `endNodeId` are regenerated from the center, the start
 * point (radius) and the end point (end angle) whenever an arc point moves.
 */
export interface PathArc {
  id: string;
  center: Vec2;
  startNodeId: string;
  endNodeId: string;
  /** +1 counter-clockwise, -1 clockwise. */
  direction: 1 | -1;
  /** Fixed radius; when absent it is derived from the start node. */
  radius?: number;
}

export type HoleMode = 'both' | 'start';
export type SubpathHoleMode = 'start' | 'end' | 'both';
/** Strip paths get a channel and holes; construction paths only shape the base. */
export type SubpathKind = 'strip' | 'construction';

/**
 * How the tape is laid for a path: along its centre, or along the contour of an
 * outline of a given size drawn around it.
 */
export type TapeRouteMode = 'center' | 'outline';

export interface Subpath {
  id: string;
  /** Optional user-facing name shown in the object tree. */
  name?: string;
  nodes: PathNode[];
  closed: boolean;
  /** Phase of the cut grid for closed loops, mm from the subpath start. */
  seamOffset: number;
  /** Overrides the global hole template for open subpaths. */
  holeMode?: SubpathHoleMode;
  /** Optional group membership; groups can be nested. */
  groupId?: string | null;
  arcs?: PathArc[];
  /** Palette entry that colours the path; absent means the active entry. */
  colorId?: string;
  kind?: SubpathKind;
  /** Per-path ribbon mode; inherits `tape.routeMode` when absent. */
  routeMode?: TapeRouteMode | null;
  /** Per-path outline size in mm; inherits `tape.outlineSize` when absent. */
  outlineSize?: number | null;
  /** Linked clone: id of the source subpath. Clones can only be moved. */
  cloneOf?: string;
  /** Offset from the source used when syncing a linked clone. */
  cloneOffset?: Vec2;
}

export interface PathGroup {
  id: string;
  name: string;
  parentId: string | null;
}

export type DisplayMode = 'solid' | 'ghost' | 'hidden';

/** Which overlay layers the editor draws. */
export interface ViewLayers {
  grid: boolean;
  guides: boolean;
  reference: boolean;
  base: boolean;
  frame: boolean;
  path: boolean;
  cutMarks: boolean;
  holes: boolean;
  rulers: boolean;
  baseContour: boolean;
  channelContour: boolean;
  tape: boolean;
  glow: boolean;
}

/**
 * Display settings live in the document, so a reopened project looks exactly the
 * way it was left: layers, body modes, transparency and the exploded view.
 */
export interface ViewSettings {
  layers: ViewLayers;
  baseDisplay: DisplayMode;
  frameDisplay: DisplayMode;
  showEdges: boolean;
  modelOpacity: number;
  overlayOpacity: number;
  explode: number;
}

export type SceneNodeKind = 'path' | 'group';

export type BaseMethod = 'rect' | 'stroke';

export interface WorkAreaSettings {
  width: number;
  height: number;
  lockAspect: boolean;
  gridStep: number;
  /** Resizing the work area scales paths, cuts and rulers with it. */
  scaleModel: boolean;
  /** Resizing the work area scales the reference image with it. */
  scaleReference: boolean;
}

/** Measuring segment in the viewport; the length is shown next to it. */
export interface RulerLine {
  id: string;
  a: Vec2;
  b: Vec2;
}

export interface ReferenceSettings {
  dataUrl?: string;
  fileName?: string;
  naturalWidth: number;
  naturalHeight: number;
  opacity: number;
  scale: number;
}

/** One palette entry: a stable id that paths reference, plus its colour. */
export interface PaletteColor {
  id: string;
  value: string;
}

export interface TapeSettings {
  width: number;
  height: number;
  cutPitch: number;
  holeDiameter: number;
  /** Radial clearance between the strip and the channel walls, mm per side. */
  channelClearance: number;
  defaultHoleMode: HoleMode;
  snapTolerance: number;
  /** Colours offered when assigning a display colour to a strip path. */
  palette?: PaletteColor[];
  /** Palette entry applied to new paths and to the current selection. */
  activeColorId?: string;
  /** Supply voltage of the tape, V. */
  voltage: number;
  /** Rated power of the tape per metre of length, W/m. */
  powerPerMeter: number;
  /** Length difference from a whole pitch still counted as a match, mm. */
  cutTolerance: number;
  /** Project-wide tape routing mode; single paths can override it. */
  routeMode: TapeRouteMode;
  /** Distance from a path to the centre of its outline ribbon, mm. */
  outlineSize: number;
}

export interface BaseSettings {
  method: BaseMethod;
  thickness: number;
  followWorkArea: boolean;
  rectWidth: number;
  rectHeight: number;
  rectRadius: number;
  strokeWidth: number;
  /** Fill closed paths with the base material (open ones stay bands). */
  fillClosed: boolean;
  /** Fill the material inside the laid tape loops (outline routing). */
  fillTapeContour: boolean;
  /** @deprecated legacy contour offset, ignored. */
  contourOffset?: number;
  channelWidthMode: 'auto' | 'manual';
  channelWidth: number;
  channelDepth: number;
  /** 3D colour of the base; the built-in shade is used when absent. */
  color?: string;
}

export interface FrameSettings {
  enabled: boolean;
  thickness: number;
  /** How far the frame extends behind the back face of the base, mm. */
  depth: number;
  /** Lip left on the base between its outer edge and the glue groove, mm. */
  edgeLip: number;
  /** Depth of the glue groove / frame tongue, mm. */
  lapDepth: number;
  glueGap: number;
  cableHoleEnabled: boolean;
  cableHoleDiameter: number;
  /** Position along the outer boundary, 0..1. */
  cableHolePosition: number;
  /** 3D colour of the frame; follows the base colour when absent. */
  color?: string;
}


export type JointKind = 'plate-glue' | 'plate-screw' | 'frame-bridge';

export type SeamKind = 'butt' | 'dovetail';

/** Shape of the seam between two base pieces. */
export interface CutSeamSettings {
  kind: SeamKind;
  /** Dovetail position along the cut, 0..1. */
  position: number;
  /** Dovetail width along the cut, mm. */
  width: number;
  /** Dovetail depth across the cut, mm. */
  depth: number;
  /** Flank angle of the dovetail, degrees. */
  angle: number;
  /** Which side gets the male tab: 1 = left of a→b, -1 = right. */
  direction: 1 | -1;
}

/** Fastening settings for one cut line. */
export interface CutJointSettings {
  kind: JointKind;
  plateLength: number;
  plateWidth: number;
  plateThickness: number;
  /** Clearance between the plate/pins and the base holes. */
  clearance: number;
  pinDiameter: number;
  pinDepth: number;
  screwDiameter: number;
  screwLength: number;
  screwPilot: number;
  screwPilotDepth: number;
  /** Length of the frame segment bridging the seam, measured along the frame profile. */
  bridgeLength: number;
  /** Manual position of the plate along the cut, 0–1; undefined = auto. */
  position?: number;
}

export interface CutLine {
  id: string;
  /** Line in the XY plane; the cut is the full vertical plane through it. */
  a: Vec2;
  b: Vec2;
  /** Template settings; also the first seam's fastening. */
  joint: CutJointSettings;
  /** Per-seam overrides, ordered along the cut from a to b. */
  joints?: CutJointSettings[];
  /** Template seam settings; also the first seam's dovetail. */
  seam: CutSeamSettings;
  /** Per-seam overrides of the seam shape, ordered along the cut from a to b. */
  seams?: CutSeamSettings[];
}

export interface CutSettings {
  enabled: boolean;
  printer: { bedX: number; bedY: number; bedZ: number; margin: number };
  /** Pieces narrower than this (mm) are merged into the smallest neighbour. */
  minPiece: number;
  /** Glue gap left between the pieces on both sides of every cut, mm. */
  gap: number;
  auto: boolean;
  cuts: CutLine[];
  /** Defaults copied into each new cut. */
  joint: CutJointSettings;
  seam: CutSeamSettings;
}

export interface ProjectDoc {
  /** 2: dovetail offsets are a fraction of their own seam. */
  schemaVersion: 2;
  name: string;
  units: 'mm';
  workArea: WorkAreaSettings;
  reference: ReferenceSettings;
  tape: TapeSettings;
  base: BaseSettings;
  frame: FrameSettings;
  subpaths: Subpath[];
  groups: PathGroup[];
  rulers: RulerLine[];
  /** Print-bed splitting and joint settings. */
  cut: CutSettings;
  view: ViewSettings;
}

export interface BuildHole {
  subpathId: string;
  x: number;
  y: number;
  /** Position along the subpath, mm. */
  at: number;
}

export interface Bounds2 {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ModelStats {
  baseVolume: number;
  frameVolume: number;
  baseArea: number;
  innerArea: number;
  cavityVolume: number;
  bbox: { min: [number, number, number]; max: [number, number, number] };
  triangles: number;
  buildMs: number;
}

/** Object a warning is about, so clicking the warning can select it. */
export type WarningTarget =
  | { kind: 'path'; id: string }
  | { kind: 'cut'; id: string }
  | { kind: 'settings'; tab: 'workArea' | 'tape' | 'model' | 'cut' };

export interface BuildWarning {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  target?: WarningTarget;
}

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  edges?: Float32Array;
}

export interface BuildResult {
  requestId: number;
  base?: MeshData;
  frame?: MeshData;
  holes: BuildHole[];
  stats?: ModelStats;
  warnings: BuildWarning[];
}
