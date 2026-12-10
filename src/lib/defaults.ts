import type {
  BaseSettings,
  CutFrameJointSettings,
  RulerLine,
  Vec2,
  CutLine,
  CutSeamSettings,
  CutSeamOverride,
  CutSettings,
  DisplayMode,
  FrameSettings,
  PathArc,
  ProjectDoc,
  ReferenceSettings,
  Subpath,
  ViewLayers,
  ViewSettings,
} from '../types/project';
import { syncClones } from '../path/clones';
import { defaultPalette, isHexColor, normalizePaletteColors, paletteEntry } from '../path/colors';
import { createSampleSubpath } from '../path/shapes';

export const STORAGE_KEY = 'neon3d.project.v1';

/** Bumped when stored data needs a migration (2: seam offsets became seam-relative). */
export const SCHEMA_VERSION = 2;

const DEFAULT_LAYERS: ViewLayers = {
  grid: true,
  guides: true,
  reference: true,
  base: true,
  frame: true,
  path: true,
  cutMarks: true,
  holes: true,
  rulers: true,
  baseContour: true,
  channelContour: true,
  tape: true,
  glow: true,
};

export function defaultViewSettings(): ViewSettings {
  return {
    layers: { ...DEFAULT_LAYERS },
    baseDisplay: 'solid',
    frameDisplay: 'solid',
    showEdges: true,
    modelOpacity: 1,
    overlayOpacity: 0.9,
    explode: 0,
  };
}

export function createDefaultProject(): ProjectDoc {
  return {
    schemaVersion: SCHEMA_VERSION,
    name: 'Neon sign',
    units: 'mm',
    workArea: {
      width: 600,
      height: 400,
      lockAspect: false,
      gridStep: 1,
      scaleModel: false,
      scaleReference: true,
    },
    snapping: {
      grid: false,
      magnet: false,
    },
    reference: {
      naturalWidth: 0,
      naturalHeight: 0,
      opacity: 0.55,
      scale: 1,
    },
    tape: {
      width: 4,
      height: 12,
      cutPitch: 25,
      holeDiameter: 4,
      channelClearance: 0.2,
      defaultHoleMode: 'both',
      snapTolerance: 2,
      palette: defaultPalette(),
      activeColorId: 'color-1',
      voltage: 12,
      powerPerMeter: 6,
      cutTolerance: 0.5,
      routeMode: 'center',
      outlineSize: 10,
    },
    base: {
      method: 'stroke',
      thickness: 6,
      rectRadius: 20,
      strokeWidth: 30,
      fillClosed: false,
      fillTapeContour: true,
      channelDepth: 4.5,
    },
    frame: {
      enabled: true,
      thickness: 4,
      depth: 20,
      edgeLip: 2,
      lapDepth: 1.5,
      glueGap: 0.15,
    },
    subpaths: [createSampleSubpath()],
    groups: [],
    rulers: [],
    view: defaultViewSettings(),
    cut: {
      enabled: false,
      printer: { bedX: 240, bedY: 240, bedZ: 240 },
      minPiece: 6,
      gap: 0.2,
      auto: false,
      cuts: [],
      frame: { enabled: true, offset: 25 },
      seam: {
        kind: 'dovetail',
        position: 0.5,
        width: 24,
        depth: 8,
        angle: 12,
        direction: 1,
      },
    },
  };
}

function positive(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function nonNegative(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function cloneProject(doc: ProjectDoc): ProjectDoc {
  return structuredClone(doc);
}

/** Merge a loaded document with defaults so older/corrupt files still open. */
function normalizeRulers(input: unknown): RulerLine[] {
  if (!Array.isArray(input)) return [];
  const rulers: RulerLine[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const a = source.a as Vec2 | undefined;
    const b = source.b as Vec2 | undefined;
    if (!a || !b || !Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
    rulers.push({
      id: typeof source.id === 'string' && source.id ? source.id : `ruler-${rulers.length + 1}`,
      a: { x: a.x, y: a.y },
      b: { x: b.x, y: b.y },
    });
  }
  return rulers;
}

/** Keep only the fields the reference actually has; older files carried offsets. */
/** Colour stored inline by older projects, before the palette had ids. */
function legacyPathColor(subpath: Subpath): unknown {
  return (subpath as unknown as { color?: unknown }).color;
}

function normalizeReference(
  input: unknown,
  fallback: ReferenceSettings,
): ReferenceSettings {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const positive = (value: unknown, otherwise: number): number =>
    Number.isFinite(value) && (value as number) > 0 ? (value as number) : otherwise;
  return {
    dataUrl: typeof source.dataUrl === 'string' ? source.dataUrl : undefined,
    fileName: typeof source.fileName === 'string' ? source.fileName : undefined,
    naturalWidth: positive(source.naturalWidth, fallback.naturalWidth),
    naturalHeight: positive(source.naturalHeight, fallback.naturalHeight),
    opacity: Math.min(1, Math.max(0.05, positive(source.opacity, fallback.opacity))),
    scale: positive(source.scale, fallback.scale),
  };
}

function ratio(value: unknown, fallback: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value as number)) : fallback;
}

function normalizeView(input: unknown, fallback: ViewSettings): ViewSettings {
  const source = input && typeof input === 'object' ? (input as Partial<ViewSettings>) : {};
  const layers = source.layers && typeof source.layers === 'object' ? source.layers : {};
  const display = (value: unknown, otherwise: DisplayMode): DisplayMode =>
    value === 'solid' || value === 'ghost' || value === 'hidden' ? value : otherwise;
  return {
    layers: Object.fromEntries(
      Object.entries(fallback.layers).map(([key, value]) => [
        key,
        typeof (layers as Record<string, unknown>)[key] === 'boolean'
          ? ((layers as Record<string, boolean>)[key])
          : value,
      ]),
    ) as unknown as ViewLayers,
    baseDisplay: display(source.baseDisplay, fallback.baseDisplay),
    frameDisplay: display(source.frameDisplay, fallback.frameDisplay),
    showEdges: source.showEdges === undefined ? fallback.showEdges : !!source.showEdges,
    modelOpacity: ratio(source.modelOpacity, fallback.modelOpacity),
    overlayOpacity: ratio(source.overlayOpacity, fallback.overlayOpacity),
    explode: ratio(source.explode, fallback.explode),
  };
}

/** Drop keys a document may still carry from retired features. */
function withoutKeys(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const copy = { ...source };
  for (const key of keys) delete copy[key];
  return copy;
}

function normalizeBase(input: unknown, fallback: BaseSettings): BaseSettings {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  // The rectangle is always the work area and the channel always follows the strip.
  const source = withoutKeys(raw, [
    'followWorkArea',
    'rectWidth',
    'rectHeight',
    'channelWidthMode',
    'channelWidth',
  ]);
  // Legacy "contour" base filled closed paths; it became the stroke fill flag.
  const legacyContour = source.method === 'contour';
  const method: BaseSettings['method'] =
    source.method === 'rect' ? 'rect' : source.method === 'stroke' ? 'stroke' : fallback.method;
  return {
    ...fallback,
    ...(source as Partial<BaseSettings>),
    method: legacyContour ? 'stroke' : method,
    fillClosed: legacyContour ? true : !!(source.fillClosed ?? fallback.fillClosed),
    fillTapeContour:
      source.fillTapeContour === undefined ? fallback.fillTapeContour : !!source.fillTapeContour,
    contourOffset: undefined,
    color: isHexColor(source.color) ? source.color : undefined,
  };
}

export function normalizeProject(input: unknown): ProjectDoc {
  const base = createDefaultProject();
  if (!input || typeof input !== 'object') return base;
  const doc = input as Partial<ProjectDoc>;
  // Palette first: paths reference its entries, and legacy files stored plain hex.
  const palette = normalizePaletteColors(doc.tape?.palette);
  const legacyActiveColor = (doc.tape as { activeColor?: unknown } | undefined)?.activeColor;
  const colorIdForValue = (value: string): string => {
    const known = palette.find((entry) => entry.value === value.toLowerCase());
    if (known) return known.id;
    const entry = paletteEntry(value);
    palette.push(entry);
    return entry.id;
  };
  const result: ProjectDoc = {
    ...base,
    ...doc,
    schemaVersion: SCHEMA_VERSION,
    units: 'mm',
    workArea: {
      ...base.workArea,
      ...(doc.workArea ?? {}),
      scaleModel: !!doc.workArea?.scaleModel,
      // Older projects let the reference follow the area, so keep that by default.
      scaleReference:
        !!doc.workArea?.scaleModel || doc.workArea?.scaleReference !== false,
    },
    snapping: {
      grid: doc.snapping?.grid === true,
      magnet: doc.snapping?.magnet === true,
    },
    reference: normalizeReference(doc.reference, base.reference),
    tape: {
      ...base.tape,
      ...(doc.tape ?? {}),
      palette,
      activeColorId:
        typeof doc.tape?.activeColorId === 'string' &&
        palette.some((entry) => entry.id === doc.tape?.activeColorId)
          ? doc.tape.activeColorId
          : isHexColor(legacyActiveColor)
            ? colorIdForValue(legacyActiveColor)
            : palette[0].id,
      voltage: positive(doc.tape?.voltage, base.tape.voltage),
      powerPerMeter: positive(doc.tape?.powerPerMeter, base.tape.powerPerMeter),
      cutTolerance: nonNegative(doc.tape?.cutTolerance, base.tape.cutTolerance),
      routeMode: doc.tape?.routeMode === 'outline' ? 'outline' : 'center',
      outlineSize: clamp(
        doc.tape?.outlineSize,
        base.tape.outlineSize,
        0.5,
        200,
      ),
    },
    base: normalizeBase(doc.base, base.base),
    frame: {
      ...base.frame,
      ...(withoutKeys(
        doc.frame && typeof doc.frame === 'object'
          ? (doc.frame as unknown as Record<string, unknown>)
          : {},
        ['cableHoleEnabled', 'cableHoleDiameter', 'cableHolePosition'],
      ) as Partial<FrameSettings>),
      color: isHexColor(doc.frame?.color) ? doc.frame.color : undefined,
    },
    subpaths: Array.isArray(doc.subpaths)
      ? doc.subpaths
          .filter((s): s is NonNullable<typeof s> => !!s && Array.isArray(s.nodes) && s.nodes.length > 0)
          .map((s) => {
            const nodes = s.nodes.map((n) => ({
              x: Number(n.x) || 0,
              y: Number(n.y) || 0,
              id: typeof n.id === 'string' && n.id ? n.id : undefined,
              in: n.in ? { x: Number(n.in.x) || 0, y: Number(n.in.y) || 0 } : undefined,
              out: n.out ? { x: Number(n.out.x) || 0, y: Number(n.out.y) || 0 } : undefined,
              smooth: n.smooth,
              kind:
                n.kind === 'corner' || n.kind === 'fillet' || n.kind === 'smooth'
                  ? n.kind
                  : n.smooth || n.in || n.out
                    ? ('smooth' as const)
                    : ('corner' as const),
              fillet:
                Number.isFinite(n.fillet) && (n.fillet as number) > 0
                  ? (n.fillet as number)
                  : undefined,
            }));
            return {
              id: s.id || `path-${Math.random().toString(36).slice(2)}`,
              name:
                typeof s.name === 'string' && s.name.trim()
                  ? s.name.trim().slice(0, 60)
                  : undefined,
              closed: !!s.closed,
              seamOffset: Number.isFinite(s.seamOffset) ? s.seamOffset : 0,
              groupId: typeof s.groupId === 'string' ? s.groupId : null,
              colorId:
                s.kind === 'construction'
                  ? undefined
                  : typeof s.colorId === 'string' &&
                      palette.some((entry) => entry.id === s.colorId)
                    ? s.colorId
                    : isHexColor(legacyPathColor(s))
                      ? colorIdForValue(legacyPathColor(s) as string)
                      : undefined,
              kind: s.kind === 'construction' ? 'construction' : 'strip',
              constructionMode:
                s.kind === 'construction' &&
                (s.constructionMode === 'fill' || s.constructionMode === 'none')
                  ? s.constructionMode
                  : undefined,
              routeMode:
                s.routeMode === 'outline' || s.routeMode === 'center' ? s.routeMode : null,
              outlineSize:
                Number.isFinite(s.outlineSize) && (s.outlineSize as number) > 0
                  ? Math.min(200, Math.max(0.5, s.outlineSize as number))
                  : null,
              cloneOf: typeof s.cloneOf === 'string' ? s.cloneOf : undefined,
              cloneOffset:
                s.cloneOffset &&
                Number.isFinite(s.cloneOffset.x) &&
                Number.isFinite(s.cloneOffset.y)
                  ? { x: s.cloneOffset.x, y: s.cloneOffset.y }
                  : undefined,
              nodes,
              arcs: normalizeArcs(s.arcs, nodes),
            };
          })
      : base.subpaths,
    groups: normalizeGroups(doc.groups),
    rulers: normalizeRulers(doc.rulers),
    cut: normalizeCut(doc.cut, base.cut, doc.schemaVersion !== SCHEMA_VERSION),
    view: normalizeView(doc.view, base.view),
  };

  const groupIds = new Set(result.groups.map((group) => group.id));
  const pathIds = new Set(result.subpaths.map((subpath) => subpath.id));
  result.subpaths = result.subpaths.map((subpath) => {
    const next =
      subpath.groupId && !groupIds.has(subpath.groupId)
        ? { ...subpath, groupId: null }
        : subpath;
    if (next.cloneOf && (!pathIds.has(next.cloneOf) || next.cloneOf === next.id)) {
      return { ...next, cloneOf: undefined, cloneOffset: undefined };
    }
    return next;
  });
  // Clones used to store generated names like "Path 3.1"; drop them so the label
  // follows the source again.
  result.subpaths = result.subpaths.map((subpath) => {
    if (!subpath.cloneOf || !subpath.name) return subpath;
    const source = result.subpaths.find((item) => item.id === subpath.cloneOf);
    const sourceIndex = source ? result.subpaths.findIndex((item) => item.id === source.id) : -1;
    const generated = /^(.*?)(\d+)\.(\d+)$/.exec(subpath.name);
    const fromSourceName = source?.name
      ? subpath.name.startsWith(`${source.name}.`)
      : false;
    const autoNumbered = !!generated && Number(generated[2]) === sourceIndex + 1;
    return autoNumbered || fromSourceName ? { ...subpath, name: undefined } : subpath;
  });
  return syncClones(result);
}

/**
 * The back wall joint is a project switch now: legacy files stored it as a joint kind
 * with the length of the wall segment spanning the seam, which is twice the offset.
 */
function normalizeFrameJoint(
  input: unknown,
  cutJoint: unknown,
  fallback: CutFrameJointSettings,
): CutFrameJointSettings {
  const source = input && typeof input === 'object' ? (input as Partial<CutFrameJointSettings>) : {};
  const joint = cutJoint && typeof cutJoint === 'object'
    ? (cutJoint as { kind?: unknown; bridgeLength?: unknown })
    : {};
  const number = (value: unknown, min: number, max: number, def: number): number => {
    const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : def;
  };
  const legacyKind = typeof joint.kind === 'string' ? joint.kind : null;
  const enabled =
    typeof source.enabled === 'boolean'
      ? source.enabled
      : legacyKind
        ? legacyKind === 'frame-bridge'
        : fallback.enabled;
  const legacyOffset =
    typeof joint.bridgeLength === 'number' ? Math.max(1, joint.bridgeLength / 2) : fallback.offset;
  return {
    enabled,
    offset: number(source.offset, 1, 200, legacyOffset),
  };
}

function normalizeCut(input: unknown, fallback: CutSettings, legacySeam = false): CutSettings {
  const source = input && typeof input === 'object' ? (input as Partial<CutSettings>) : {};
  const printer = source.printer ?? fallback.printer;
  const number = (value: unknown, min: number, max: number, def: number): number => {
    const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : def;
  };
  const seen = new Set<string>();
  const cuts: CutLine[] = [];
  if (Array.isArray(source.cuts)) {
    for (const item of source.cuts) {
      if (!item || typeof item !== 'object') continue;
      const cut = item as Partial<CutLine>;
      if (typeof cut.id !== 'string' || !cut.id || seen.has(cut.id)) continue;
      if (!cut.a || !cut.b) continue;
      if (!Number.isFinite(cut.a.x) || !Number.isFinite(cut.a.y)) continue;
      if (!Number.isFinite(cut.b.x) || !Number.isFinite(cut.b.y)) continue;
      if (Math.hypot(cut.b.x - cut.a.x, cut.b.y - cut.a.y) < 0.5) continue;
      seen.add(cut.id);
      const seam = normalizeSeam(cut.seam, fallback.seam);
      const legacyOffset = (cut as { joint?: { bridgeLength?: unknown } }).joint?.bridgeLength;
      // Older files stored the dovetail offset along the whole cut; it is now a
      // fraction of its own seam, so a legacy value cannot be reused.
      if (legacySeam) {
        seam.position = 0.5;
      }
      const seams = Array.isArray(cut.seams)
        ? cut.seams.map((item) => normalizeSeamOverride(item))
        : [];
      if (legacySeam) {
        for (const item of seams) if (item.position !== undefined) item.position = 0.5;
      }
      cuts.push({
        id: cut.id,
        a: { x: cut.a.x, y: cut.a.y },
        b: { x: cut.b.x, y: cut.b.y },
        seam,
        seams: seams.length > 0 ? seams : undefined,
        frameOffset:
          typeof legacyOffset === 'number' && Number.isFinite(legacyOffset)
            ? Math.max(1, Math.min(200, legacyOffset / 2))
            : undefined,
      });
    }
  }
  const frameJoint = normalizeFrameJoint(
    (source as { frame?: unknown }).frame,
    (source as { joint?: unknown }).joint,
    fallback.frame,
  );
  const seamDefaults = normalizeSeam(source.seam, fallback.seam);
  // Butt was the legacy default, so a template that still says "butt" was never
  // touched: give freshly created cuts the dovetail. Existing cuts keep their seam.
  if (seamDefaults.kind === 'butt' && fallback.seam.kind !== 'butt') {
    seamDefaults.kind = fallback.seam.kind;
  }
  return {
    enabled: !!source.enabled,
    printer: {
      bedX: number(printer.bedX, 60, 2000, fallback.printer.bedX),
      bedY: number(printer.bedY, 60, 2000, fallback.printer.bedY),
      bedZ: number(printer.bedZ, 60, 2000, fallback.printer.bedZ),
    },
    auto: !!source.auto,
    minPiece: number(source.minPiece, 0, 30, fallback.minPiece),
    gap: number(source.gap, 0, 3, fallback.gap),
    cuts,
    frame: frameJoint,
    seam: legacySeam ? { ...seamDefaults, position: 0.5 } : seamDefaults,
  };
}

/** A seam override keeps only the keys the file actually sets. */
function normalizeSeamOverride(input: unknown): CutSeamOverride {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const number = (value: unknown, min: number, max: number): number | undefined => {
    const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : undefined;
  };
  const override: CutSeamOverride = {};
  if (source.kind === 'dovetail' || source.kind === 'butt') override.kind = source.kind;
  const position = number(source.position, 0, 1);
  if (position !== undefined) override.position = position;
  const width = number(source.width, 8, 120);
  if (width !== undefined) override.width = width;
  const depth = number(source.depth, 2, 40);
  if (depth !== undefined) override.depth = depth;
  const angle = number(source.angle, 0, 30);
  if (angle !== undefined) override.angle = angle;
  if (source.direction === 1 || source.direction === -1) override.direction = source.direction;
  return override;
}

function normalizeSeam(input: unknown, fallback: CutSeamSettings): CutSeamSettings {
  const source = input && typeof input === 'object' ? (input as Partial<CutSeamSettings>) : {};
  const number = (value: unknown, min: number, max: number, def: number): number => {
    const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : def;
  };
  return {
    kind: source.kind === 'dovetail' ? 'dovetail' : 'butt',
    position: number(source.position, 0, 1, fallback.position),
    width: number(source.width, 8, 120, fallback.width),
    depth: number(source.depth, 2, 40, fallback.depth),
    angle: number(source.angle, 0, 30, fallback.angle),
    direction: source.direction === -1 ? -1 : 1,
  };
}

function normalizeArcs(
  input: unknown,
  nodes: { id?: string }[],
): PathArc[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const nodeIds = new Set(nodes.map((node) => node.id).filter((id): id is string => !!id));
  const seen = new Set<string>();
  const arcs: PathArc[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const arc = item as Partial<PathArc>;
    if (typeof arc.id !== 'string' || seen.has(arc.id)) continue;
    if (!arc.center || !Number.isFinite(arc.center.x) || !Number.isFinite(arc.center.y)) continue;
    if (typeof arc.startNodeId !== 'string' || typeof arc.endNodeId !== 'string') continue;
    if (arc.startNodeId === arc.endNodeId) continue;
    if (!nodeIds.has(arc.startNodeId) || !nodeIds.has(arc.endNodeId)) continue;
    if (arc.direction !== 1 && arc.direction !== -1) continue;
    seen.add(arc.id);
    arcs.push({
      id: arc.id,
      center: { x: arc.center.x, y: arc.center.y },
      startNodeId: arc.startNodeId,
      endNodeId: arc.endNodeId,
      direction: arc.direction,
    });
  }
  return arcs.length > 0 ? arcs : undefined;
}

function normalizeGroups(input: unknown): ProjectDoc['groups'] {
  if (!Array.isArray(input)) return [];
  const groups = input
    .filter(
      (group): group is NonNullable<typeof group> =>
        !!group && typeof group === 'object' && typeof group.id === 'string',
    )
    .map((group) => ({
      id: group.id,
      name: typeof group.name === 'string' && group.name.trim() ? group.name : 'Group',
      parentId: typeof group.parentId === 'string' ? group.parentId : null,
    }));
  const ids = new Set(groups.map((group) => group.id));
  const byId = new Map(groups.map((group) => [group.id, group]));
  for (const group of groups) {
    if (group.parentId && !ids.has(group.parentId)) group.parentId = null;
    // Break cycles by walking up the parent chain.
    const seen = new Set<string>([group.id]);
    let parent = group.parentId;
    while (parent) {
      if (seen.has(parent)) {
        group.parentId = null;
        break;
      }
      seen.add(parent);
      parent = byId.get(parent)?.parentId ?? null;
    }
  }
  return groups;
}
