import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '../lib/defaults';
import { penContinuation } from '../path/pen';
import type { ProjectDoc, Subpath } from '../types/project';

const open = (id: string, x: number, y: number, extra: Partial<Subpath> = {}): Subpath => ({
  id,
  closed: false,
  seamOffset: 0,
  groupId: null,
  nodes: [
    { x, y },
    { x: x + 20, y },
  ],
  ...extra,
});

const doc = (subpaths: Subpath[]): ProjectDoc => ({
  ...createDefaultProject(),
  groups: [],
  subpaths,
});

describe('penContinuation', () => {
  it('extends an open path when the cursor is near its last node', () => {
    const project = doc([open('a', 0, 0)]);
    expect(penContinuation(project, 'a', 'a', { x: 21, y: 0 }, 5)?.id).toBe('a');
  });

  it('keeps extending the drawn path wherever the cursor is', () => {
    const project = doc([open('a', 0, 0)]);
    expect(penContinuation(project, 'a', 'a', { x: 80, y: 0 }, 5)?.id).toBe('a');
  });

  it('starts a new path when a selected path is not near the cursor', () => {
    const project = doc([open('a', 0, 0)]);
    expect(penContinuation(project, 'a', null, { x: 80, y: 0 }, 5)).toBeNull();
  });

  it('starts a new path after the focus was released', () => {
    const project = doc([open('a', 0, 0)]);
    expect(penContinuation(project, null, 'a', { x: 20, y: 0 }, 5)).toBeNull();
  });

  it('never continues a closed path', () => {
    const project = doc([open('a', 0, 0, { closed: true })]);
    expect(penContinuation(project, 'a', 'a', { x: 20, y: 0 }, 5)).toBeNull();
  });
});
