import type { PaletteColor, ProjectDoc, Subpath } from '../types/project';
import { makeId } from '../lib/id';
import { rootSourceId } from './clones';

export const DEFAULT_PALETTE = [
  '#ff4fd8',
  '#4fe3ff',
  '#ffe14f',
  '#8cff4f',
  '#ff8a4f',
  '#b18cff',
];

export const DEFAULT_PATH_COLOR = '#93a4b8';
/** Built-in 3D shades, used until the model colours are set. */
export const DEFAULT_BASE_COLOR = '#9fb3c4';
export const DEFAULT_FRAME_COLOR = '#caa36d';
export const CONSTRUCTION_COLOR = '#6f7d8c';
export const MAX_PALETTE_SIZE = 12;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

/** A palette entry with a stable id, so paths can reference it. */
export function paletteEntry(value: string): PaletteColor {
  return { id: makeId('color'), value: value.toLowerCase() };
}

export function defaultPalette(): PaletteColor[] {
  return DEFAULT_PALETTE.map((value, index) => ({ id: `color-${index + 1}`, value }));
}

/**
 * Palette of any project, legacy included: older files stored plain hex strings,
 * which get fresh ids the paths can then reference.
 */
export function normalizePaletteColors(input: unknown): PaletteColor[] {
  if (!Array.isArray(input)) return defaultPalette();
  // Legacy entries were plain hex strings: give them ids and drop repeats. Entries
  // that already carry an id keep it, so paths never lose their reference.
  const legacySeen = new Set<string>();
  const colors: PaletteColor[] = [];
  for (const item of input) {
    if (item && typeof item === 'object' && typeof (item as PaletteColor).id === 'string') {
      const entry = item as PaletteColor;
      if (!isHexColor(entry.value)) continue;
      colors.push({ id: entry.id, value: entry.value.toLowerCase() });
    } else if (isHexColor(item)) {
      const value = item.toLowerCase();
      if (legacySeen.has(value)) continue;
      legacySeen.add(value);
      colors.push({ id: makeId('color'), value });
    }
    if (colors.length >= MAX_PALETTE_SIZE) break;
  }
  return colors.length > 0 ? colors : defaultPalette();
}

export function paletteOf(doc: ProjectDoc): PaletteColor[] {
  return normalizePaletteColors(doc.tape.palette);
}

export function paletteValue(doc: ProjectDoc, id: string | null | undefined): string | undefined {
  if (!id) return undefined;
  return paletteOf(doc).find((entry) => entry.id === id)?.value;
}

export function activeColorId(doc: ProjectDoc): string {
  const palette = paletteOf(doc);
  const id = doc.tape.activeColorId;
  if (id && palette.some((entry) => entry.id === id)) return id;
  return palette[0].id;
}

/** The path a clone copies its geometry and inherited colour from. */
export function sourceSubpath(doc: ProjectDoc, subpath: Subpath): Subpath | undefined {
  if (!subpath.cloneOf) return subpath;
  const rootId = rootSourceId(doc.subpaths, subpath.id);
  return rootId ? doc.subpaths.find((item) => item.id === rootId) : undefined;
}

function basePathColor(doc: ProjectDoc, subpath: Subpath): string {
  const own = paletteValue(doc, subpath.colorId);
  return own ?? paletteValue(doc, activeColorId(doc)) ?? DEFAULT_PATH_COLOR;
}

/** Effective colour of a clone's root source. */
export function inheritedPathColor(doc: ProjectDoc, subpath: Subpath): string | undefined {
  if (!subpath.cloneOf) return undefined;
  const source = sourceSubpath(doc, subpath);
  if (!source) return undefined;
  return basePathColor(doc, source);
}

/** Display/glow colour: own entry → inherited source entry → the active entry. */
export function effectivePathColor(doc: ProjectDoc, subpath: Subpath): string {
  if (subpath.kind === 'construction') return CONSTRUCTION_COLOR;
  if (subpath.cloneOf && !subpath.colorId) {
    return inheritedPathColor(doc, subpath) ?? basePathColor(doc, subpath);
  }
  return basePathColor(doc, subpath);
}
