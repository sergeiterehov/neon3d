import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '../lib/defaults';
import { makeClone, syncClones } from '../path/clones';
import type { ProjectDoc, Subpath } from '../types/project';

const source: Subpath = {
  id: 'source',
  closed: false,
  seamOffset: 0,
  color: '#ff7a1a',
  nodes: [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
  ],
};

const projectWith = (subpaths: Subpath[]): ProjectDoc => ({
  ...createDefaultProject(),
  subpaths,
});

describe('linked clones', () => {
  it('keeps the document identity when nothing moved', () => {
    const clone = makeClone(source, { x: 10, y: 5 }, null);
    const doc = projectWith([source, clone]);
    // A ruler drag produces a new document with the same paths: syncing must not
    // touch them, otherwise the worker is asked to rebuild the whole plan.
    const synced = syncClones(doc);
    expect(synced).toBe(doc);
    expect(synced.subpaths[1]).toBe(clone);
  });

  it('rebuilds the clone once its source moves', () => {
    const clone = makeClone(source, { x: 10, y: 5 }, null);
    const moved: Subpath = {
      ...source,
      nodes: [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
      ],
    };
    const synced = syncClones(projectWith([moved, clone]));
    expect(synced.subpaths[1]).not.toBe(clone);
    expect(synced.subpaths[1].nodes[1]).toMatchObject({ x: 90, y: 5 });
  });
});
