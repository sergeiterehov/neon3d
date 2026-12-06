import { describe, expect, it } from 'vitest';
import { boundsOfSubpaths } from '../path/segments';
import { parseSvgInput, transformImportedSubpaths } from '../path/svgImport';

describe('SVG import', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200mm" height="100mm" viewBox="0 0 400 200">
    <g transform="translate(20 10)">
      <rect x="0" y="0" width="100" height="50"/>
      <circle cx="250" cy="100" r="40"/>
    </g>
  </svg>`;

  it('reads paths, shapes, groups and physical units', () => {
    const parsed = parseSvgInput(svg);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.subpaths).toHaveLength(2);
    expect(parsed.unitScale).toBeCloseTo(0.5, 6);
    expect(parsed.width).toBeCloseTo(200, 6);
  });

  it('applies native units, flips Y and keeps the size', () => {
    const single = `<svg xmlns="http://www.w3.org/2000/svg" width="200mm" height="100mm" viewBox="0 0 400 200">
      <g transform="translate(20 10)"><rect x="0" y="0" width="100" height="50"/></g>
    </svg>`;
    const parsed = parseSvgInput(single);
    const transformed = transformImportedSubpaths(
      parsed.subpaths,
      {
        mode: 'native',
        factor: 1,
        flipY: true,
        center: false,
        workArea: { width: 600, height: 400 },
      },
      parsed.unitScale,
    );
    const bounds = boundsOfSubpaths(transformed);
    expect(bounds).not.toBeNull();
    if (!bounds) return;
    expect(bounds.maxX - bounds.minX).toBeCloseTo(50, 4);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(25, 4);
  });

  it('fits the imported content into the work area', () => {
    const parsed = parseSvgInput(svg);
    const transformed = transformImportedSubpaths(
      parsed.subpaths,
      {
        mode: 'fit',
        factor: 1,
        flipY: true,
        center: true,
        workArea: { width: 600, height: 400 },
        margin: 0.04,
      },
      parsed.unitScale,
    );
    const bounds = boundsOfSubpaths(transformed);
    expect(bounds).not.toBeNull();
    if (!bounds) return;
    expect(bounds.maxX - bounds.minX).toBeLessThanOrEqual(600);
    expect(bounds.maxY - bounds.minY).toBeLessThanOrEqual(400);
    expect(Math.abs((bounds.minX + bounds.maxX) / 2)).toBeLessThan(0.01);
    expect(Math.abs((bounds.minY + bounds.maxY) / 2)).toBeLessThan(0.01);
  });

  it('supports raw path data without an SVG wrapper', () => {
    const parsed = parseSvgInput('M 0 0 L 100 0 L 100 50 Z');
    expect(parsed.subpaths).toHaveLength(1);
    expect(parsed.subpaths[0].closed).toBe(true);
  });
});
