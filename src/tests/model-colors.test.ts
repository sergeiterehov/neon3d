import { describe, expect, it } from 'vitest';
import { normalizeProject } from '../lib/defaults';
import { createDefaultProject } from '../lib/defaults';
import type { Subpath } from '../types/project';

describe('model colours', () => {
  it('keeps base and frame colours', () => {
    const doc = createDefaultProject();
    doc.base.color = '#cc3333';
    doc.frame.color = '#33cc33';
    const normalized = normalizeProject(doc);
    expect(normalized.base.color).toBe('#cc3333');
    expect(normalized.frame.color).toBe('#33cc33');
  });

  it('drops junk colours', () => {
    const normalized = normalizeProject({ base: { color: 'red' }, frame: { color: '#zzz' } } as never);
    expect(normalized.base.color).toBeUndefined();
    expect(normalized.frame.color).toBeUndefined();
  });
});

describe('tape segments', () => {
  it('counts one piece per path and more when auto-split cuts them', async () => {
    const { stripSegmentCounts } = await import('../geometry/strips');
    const base: Subpath = {
      id: 'p1',
      closed: false,
      seamOffset: 0,
      nodes: [
        { x: -50, y: 0 },
        { x: 50, y: 0 },
      ],
    };
    const crossing: Subpath = {
      id: 'p2',
      closed: false,
      seamOffset: 0,
      nodes: [
        { x: 0, y: -50 },
        { x: 0, y: 50 },
      ],
    };
    const off = stripSegmentCounts([base, crossing], 4, false);
    expect([...off.values()]).toEqual([1, 1]);
    const on = stripSegmentCounts([base, crossing], 4, true);
    expect(on.get('p1')).toBe(1);
    expect(on.get('p2')).toBe(2);
  });
});
