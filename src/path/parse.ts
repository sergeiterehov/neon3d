import svgpath from 'svgpath';
import type { PathNode, Subpath, Vec2 } from '../types/project';
import { makeId } from '../lib/id';
import { dist, segmentsOf } from './segments';

export interface ParseResult {
  subpaths: Subpath[];
  errors: string[];
}

/** Parse SVG path data into editable subpaths. Coordinates are used as-is. */
export function parsePathData(d: string, matrix?: number[]): ParseResult {
  const errors: string[] = [];
  if (!d.trim()) return { subpaths: [], errors: ['Empty path data'] };
  let normalized = svgpath(d);
  if (normalized.err) return { subpaths: [], errors: [normalized.err] };
  if (matrix && matrix.length === 6) normalized = normalized.matrix(matrix);
  normalized = normalized.abs().unshort().unarc();
  if (normalized.err) return { subpaths: [], errors: [normalized.err] };

  const subpaths: Subpath[] = [];
  let nodes: PathNode[] = [];
  let current: Vec2 = { x: 0, y: 0 };
  let start: Vec2 = { x: 0, y: 0 };
  let closedFlag = false;
  let afterClose = false;

  const finish = (closed: boolean) => {
    if (nodes.length < 2) {
      nodes = [];
      closedFlag = false;
      return;
    }
    if (closed && nodes.length > 1) {
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (dist(first, last) < 1e-6) {
        const merged: PathNode = { ...first, in: last.in ?? first.in };
        nodes[0] = merged;
        nodes.pop();
      }
    }
    if (nodes.length > 0) {
      const cleaned = dedupeNodes(nodes);
      if (cleaned.length > 0) {
        subpaths.push({
          id: makeId('path'),
          nodes: cleaned,
          closed,
          seamOffset: 0,
        });
      }
    }
    nodes = [];
    closedFlag = false;
  };

  try {
    normalized.iterate((segment) => {
      const cmd = segment[0];
      if (cmd === 'M') afterClose = false;
      if (afterClose && (cmd === 'L' || cmd === 'H' || cmd === 'V' || cmd === 'C' || cmd === 'Q')) {
        nodes = [{ x: start.x, y: start.y }];
        afterClose = false;
      }
      switch (cmd) {
        case 'M': {
          if (nodes.length > 0) finish(false);
          const p = { x: segment[1], y: segment[2] };
          nodes = [{ ...p }];
          current = p;
          start = p;
          break;
        }
        case 'L': {
          const p = { x: segment[1], y: segment[2] };
          nodes.push({ ...p });
          current = p;
          break;
        }
        case 'H': {
          const p = { x: segment[1], y: current.y };
          nodes.push({ ...p });
          current = p;
          break;
        }
        case 'V': {
          const p = { x: current.x, y: segment[1] };
          nodes.push({ ...p });
          current = p;
          break;
        }
        case 'C': {
          const c1 = { x: segment[1], y: segment[2] };
          const c2 = { x: segment[3], y: segment[4] };
          const p = { x: segment[5], y: segment[6] };
          if (nodes.length === 0) nodes.push({ x: current.x, y: current.y });
          nodes[nodes.length - 1].out = c1;
          nodes.push({ x: p.x, y: p.y, in: c2 });
          current = p;
          break;
        }
        case 'Q': {
          const q = { x: segment[1], y: segment[2] };
          const p = { x: segment[3], y: segment[4] };
          if (nodes.length === 0) nodes.push({ x: current.x, y: current.y });
          const p0 = nodes[nodes.length - 1];
          nodes[nodes.length - 1].out = {
            x: p0.x + (2 / 3) * (q.x - p0.x),
            y: p0.y + (2 / 3) * (q.y - p0.y),
          };
          nodes.push({
            x: p.x,
            y: p.y,
            in: { x: p.x + (2 / 3) * (q.x - p.x), y: p.y + (2 / 3) * (q.y - p.y) },
          });
          current = p;
          break;
        }
        case 'Z':
        case 'z': {
          closedFlag = true;
          finish(true);
          current = start;
          afterClose = true;
          break;
        }
        default:
          errors.push(`Unsupported SVG command: ${cmd}`);
      }
    });
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }
  if (nodes.length > 0) finish(closedFlag);
  return { subpaths: subpaths.filter((s) => s.nodes.length > 0), errors };
}

function dedupeNodes(nodes: PathNode[]): PathNode[] {
  const result: PathNode[] = [];
  for (const node of nodes) {
    const prev = result[result.length - 1];
    if (prev && dist(prev, node) < 1e-9 && !node.in && !node.out) continue;
    result.push({ ...node });
  }
  return result;
}

export function pathToString(subpaths: Subpath[]): string {
  const parts: string[] = [];
  for (const subpath of subpaths) {
    if (subpath.nodes.length === 0) continue;
    const first = subpath.nodes[0];
    parts.push(`M ${round(first.x)} ${round(first.y)}`);
    for (const seg of segmentsOf(subpath)) {
      if (seg.isLine) {
        parts.push(`L ${round(seg.b.x)} ${round(seg.b.y)}`);
      } else {
        parts.push(
          `C ${round(seg.c1.x)} ${round(seg.c1.y)} ${round(seg.c2.x)} ${round(seg.c2.y)} ${round(seg.b.x)} ${round(seg.b.y)}`,
        );
      }
    }
    if (subpath.closed) parts.push('Z');
  }
  return parts.join(' ');
}

function round(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}
