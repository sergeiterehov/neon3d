import type { ProjectDoc, Subpath } from '../types/project';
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

export function normalizePalette(input: unknown): string[] {
  if (!Array.isArray(input)) return [...DEFAULT_PALETTE];
  const colors = input.filter(isHexColor).slice(0, MAX_PALETTE_SIZE);
  return colors.length > 0 ? colors : [...DEFAULT_PALETTE];
}

export function paletteOf(doc: ProjectDoc): string[] {
  return normalizePalette(doc.tape.palette);
}

/** The path a clone copies its geometry and inherited colour from. */
export function sourceSubpath(doc: ProjectDoc, subpath: Subpath): Subpath | undefined {
  if (!subpath.cloneOf) return subpath;
  const rootId = rootSourceId(doc.subpaths, subpath.id);
  return rootId ? doc.subpaths.find((item) => item.id === rootId) : undefined;
}

function basePathColor(doc: ProjectDoc, subpath: Subpath, _index: number): string {
  if (subpath.color) return subpath.color;
  return doc.tape.activeColor ?? DEFAULT_PATH_COLOR;
}

/** Effective colour of a clone's root source, including its palette entry. */
export function inheritedPathColor(doc: ProjectDoc, subpath: Subpath): string | undefined {
  if (!subpath.cloneOf) return undefined;
  const source = sourceSubpath(doc, subpath);
  if (!source) return undefined;
  const sourceIndex = doc.subpaths.findIndex((item) => item.id === source.id);
  return basePathColor(doc, source, sourceIndex);
}

/** Display/glow colour: own override → inherited source colour → palette entry by path index. */
export function effectivePathColor(
  doc: ProjectDoc,
  subpath: Subpath,
  index: number,
): string {
  if (subpath.kind === 'construction') return CONSTRUCTION_COLOR;
  if (subpath.color) return subpath.color;
  if (subpath.cloneOf) return inheritedPathColor(doc, subpath) ?? basePathColor(doc, subpath, index);
  return basePathColor(doc, subpath, index);
}
