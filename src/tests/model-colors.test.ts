import { describe, expect, it } from 'vitest';
import { normalizeProject } from '../lib/defaults';
import { createDefaultProject } from '../lib/defaults';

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
