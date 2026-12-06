import type { Subpath } from '../types/project';
import { parsePathData } from './parse';
import { boundsOfSubpaths } from './segments';
import { fitSubpathsToArea, scaleSubpath, translateSubpath } from './edit';

export interface SvgImportOptions {
  mode: 'fit' | 'factor' | 'native';
  factor: number;
  flipY: boolean;
  center: boolean;
  workArea: { width: number; height: number };
  margin?: number;
}

export interface SvgParseResult {
  subpaths: Subpath[];
  warnings: string[];
  unitScale: number;
  width?: number;
  height?: number;
}

type Matrix = [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function parseTransform(value: string | null): Matrix {
  if (!value) return IDENTITY;
  let matrix: Matrix = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value))) {
    const name = match[1];
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (nums.some((n) => !Number.isFinite(n))) continue;
    let t: Matrix = IDENTITY;
    switch (name) {
      case 'matrix':
        if (nums.length === 6) t = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
        break;
      case 'translate':
        t = [1, 0, 0, 1, nums[0] ?? 0, nums[1] ?? 0];
        break;
      case 'scale': {
        const sx = nums[0] ?? 1;
        t = [sx, 0, 0, nums[1] ?? sx, 0, 0];
        break;
      }
      case 'rotate': {
        const angle = ((nums[0] ?? 0) * Math.PI) / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const rot: Matrix = [cos, sin, -sin, cos, 0, 0];
        if (nums.length >= 3) {
          const cx = nums[1];
          const cy = nums[2];
          t = multiply(multiply([1, 0, 0, 1, cx, cy], rot), [1, 0, 0, 1, -cx, -cy]);
        } else {
          t = rot;
        }
        break;
      }
      case 'skewX':
        t = [1, 0, Math.tan(((nums[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
        break;
      case 'skewY':
        t = [1, Math.tan(((nums[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
        break;
      default:
        break;
    }
    matrix = multiply(matrix, t);
  }
  return matrix;
}

function num(value: string | null, fallback = 0): number {
  const parsed = Number.parseFloat(value ?? '');
  return Number.isFinite(parsed) ? parsed : fallback;
}

function rectToPath(el: Element): string {
  const x = num(el.getAttribute('x'));
  const y = num(el.getAttribute('y'));
  const w = num(el.getAttribute('width'));
  const h = num(el.getAttribute('height'));
  let rx = num(el.getAttribute('rx'), -1);
  let ry = num(el.getAttribute('ry'), -1);
  if (rx < 0 && ry < 0) {
    rx = 0;
    ry = 0;
  } else if (rx < 0) rx = ry;
  else if (ry < 0) ry = rx;
  rx = Math.min(rx, w / 2);
  ry = Math.min(ry, h / 2);
  if (rx <= 0 || ry <= 0) {
    return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
  }
  return [
    `M ${x + rx} ${y}`,
    `H ${x + w - rx}`,
    `A ${rx} ${ry} 0 0 1 ${x + w} ${y + ry}`,
    `V ${y + h - ry}`,
    `A ${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}`,
    `H ${x + rx}`,
    `A ${rx} ${ry} 0 0 1 ${x} ${y + h - ry}`,
    `V ${y + ry}`,
    `A ${rx} ${ry} 0 0 1 ${x + rx} ${y}`,
    'Z',
  ].join(' ');
}

function circleToPath(el: Element): string {
  const cx = num(el.getAttribute('cx'));
  const cy = num(el.getAttribute('cy'));
  const r = num(el.getAttribute('r'));
  return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
}

function ellipseToPath(el: Element): string {
  const cx = num(el.getAttribute('cx'));
  const cy = num(el.getAttribute('cy'));
  const rx = num(el.getAttribute('rx'));
  const ry = num(el.getAttribute('ry'));
  return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
}

function pointsToPath(el: Element, close: boolean): string {
  const raw = el.getAttribute('points') ?? '';
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (nums.length < 4) return '';
  const parts: string[] = [`M ${nums[0]} ${nums[1]}`];
  for (let i = 2; i + 1 < nums.length; i += 2) {
    parts.push(`L ${nums[i]} ${nums[i + 1]}`);
  }
  if (close) parts.push('Z');
  return parts.join(' ');
}

function elementToPath(el: Element): string | null {
  const tag = el.tagName.toLowerCase();
  switch (tag) {
    case 'path':
      return el.getAttribute('d');
    case 'rect':
      return rectToPath(el);
    case 'circle':
      return circleToPath(el);
    case 'ellipse':
      return ellipseToPath(el);
    case 'line':
      return `M ${num(el.getAttribute('x1'))} ${num(el.getAttribute('y1'))} L ${num(el.getAttribute('x2'))} ${num(el.getAttribute('y2'))}`;
    case 'polyline':
      return pointsToPath(el, false);
    case 'polygon':
      return pointsToPath(el, true);
    default:
      return null;
  }
}

const SKIP_TAGS = new Set(['defs', 'clippath', 'mask', 'symbol', 'marker', 'pattern', 'lineargradient', 'radialgradient', 'filter', 'title', 'desc', 'metadata', 'style', 'script']);

function physicalScale(svg: Element): { scale: number; width?: number; height?: number } {
  const widthAttr = svg.getAttribute('width') ?? '';
  const heightAttr = svg.getAttribute('height') ?? '';
  const unit = (value: string): number | null => {
    const m = value.trim().match(/^([0-9.]+)\s*(mm|cm|in|pt|pc|px)?$/i);
    if (!m) return null;
    const n = Number.parseFloat(m[1]);
    if (!Number.isFinite(n)) return null;
    switch ((m[2] ?? '').toLowerCase()) {
      case 'mm':
        return n;
      case 'cm':
        return n * 10;
      case 'in':
        return n * 25.4;
      case 'pt':
        return n * (25.4 / 72);
      case 'pc':
        return n * (25.4 / 6);
      case '':
      case 'px':
        return n;
      default:
        return null;
    }
  };
  const w = unit(widthAttr);
  const h = unit(heightAttr);
  const hasPhysical = /mm|cm|in|pt|pc/i.test(widthAttr) || /mm|cm|in|pt|pc/i.test(heightAttr);
  const viewBox = svg.getAttribute('viewBox');
  if (hasPhysical && viewBox) {
    const vb = viewBox
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (vb.length === 4 && vb[2] > 0) {
      const sx = (w ?? vb[2]) / vb[2];
      const sy = vb[3] > 0 ? (h ?? vb[3]) / vb[3] : sx;
      return { scale: Math.min(sx, sy), width: w ?? undefined, height: h ?? undefined };
    }
  }
  return { scale: hasPhysical ? 1 : 1, width: w ?? undefined, height: h ?? undefined };
}

export function parseSvgInput(input: string): SvgParseResult {
  const text = input.trim();
  if (!text) return { subpaths: [], warnings: ['Empty input'], unitScale: 1 };
  if (!/<svg[\s>]/i.test(text) && !/^<svg/i.test(text)) {
    const parsed = parsePathData(text);
    return { subpaths: parsed.subpaths, warnings: parsed.errors, unitScale: 1 };
  }
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    return { subpaths: [], warnings: ['SVG parse error'], unitScale: 1 };
  }
  const svg = doc.documentElement;
  if (!svg || svg.tagName.toLowerCase() !== 'svg') {
    return { subpaths: [], warnings: ['No <svg> root element'], unitScale: 1 };
  }
  const unit = physicalScale(svg);
  const subpaths: Subpath[] = [];
  const warnings: string[] = [];

  const walk = (el: Element, parent: Matrix) => {
    const tag = el.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return;
    const style = el.getAttribute('style') ?? '';
    if (el.getAttribute('display') === 'none' || /display\s*:\s*none/i.test(style)) return;
    const matrix = multiply(parent, parseTransform(el.getAttribute('transform')));
    const d = elementToPath(el);
    if (d) {
      const parsed = parsePathData(d, matrix);
      subpaths.push(...parsed.subpaths);
      warnings.push(...parsed.errors);
    } else if (tag === 'use' || tag === 'text' || tag === 'image') {
      warnings.push(`Skipped unsupported element <${tag}>`);
    }
    for (const child of Array.from(el.children)) {
      walk(child, matrix);
    }
  };
  walk(svg, IDENTITY);
  if (Array.from(svg.querySelectorAll('use')).length > 0) {
    warnings.push('SVG <use> references are not expanded');
  }
  return { subpaths, warnings, unitScale: unit.scale, width: unit.width, height: unit.height };
}

export function transformImportedSubpaths(
  input: Subpath[],
  options: SvgImportOptions,
  sourceUnitScale = 1,
): Subpath[] {
  let subpaths = input;
  if (options.flipY) {
    subpaths = subpaths.map((subpath) => ({
      ...subpath,
      nodes: subpath.nodes.map((node) => ({
        ...node,
        y: -node.y,
        in: node.in ? { x: node.in.x, y: -node.in.y } : undefined,
        out: node.out ? { x: node.out.x, y: -node.out.y } : undefined,
      })),
    }));
  }
  if (options.mode === 'factor') {
    const factor = Number.isFinite(options.factor) && options.factor > 0 ? options.factor : 1;
    subpaths = subpaths.map((subpath) => scaleSubpath(subpath, factor * sourceUnitScale, { x: 0, y: 0 }));
  } else if (options.mode === 'native') {
    subpaths = subpaths.map((subpath) => scaleSubpath(subpath, sourceUnitScale, { x: 0, y: 0 }));
  }
  if (options.center) {
    const bounds = boundsOfSubpaths(subpaths);
    if (bounds) {
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      subpaths = subpaths.map((subpath) => translateSubpath(subpath, -cx, -cy));
    }
  }
  if (options.mode === 'fit') {
    subpaths = fitSubpathsToArea(
      subpaths,
      options.workArea.width,
      options.workArea.height,
      options.margin ?? 0.04,
    );
  }
  return subpaths;
}
