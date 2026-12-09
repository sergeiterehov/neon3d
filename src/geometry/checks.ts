import type { BuildHole, BuildWarning, ProjectDoc, Subpath, WarningTarget } from '../types/project';
import { isOutlinePath, pathOutlineSize } from '../path/route';
import { boundsOfSubpaths, flattenSubpath, nearestOnSubpath } from '../path/segments';
import type { StripMetrics } from '../path/strip';
import { bandsFromSubpaths, findStripOverlaps } from './strips';
import { computeOutlineRuns } from './runs';

function pointInRing(points: { x: number; y: number }[], p: { x: number; y: number }): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i];
    const b = points[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-12) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function distanceToPaths(subpaths: Subpath[], point: { x: number; y: number }): number {
  let best = Infinity;
  for (const subpath of subpaths) {
    const nearest = nearestOnSubpath(subpath, point);
    if (nearest && nearest.distance < best) best = nearest.distance;
  }
  return best;
}

function distanceToPolyline(points: { x: number; y: number }[], point: { x: number; y: number }): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t =
      lengthSq < 1e-12
        ? 0
        : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq));
    best = Math.min(best, Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t)));
  }
  return best;
}

/**
 * Centre lines that get a material band in the stroke base method: the outline
 * runs plus every drawn path that is not routed as an outline.
 */
function baseStrokeCentres(doc: ProjectDoc): { x: number; y: number }[][] {
  const centres: { x: number; y: number }[][] = computeOutlineRuns(doc).runs.map(
    (run) => run.points,
  );
  for (const subpath of doc.subpaths) {
    if (subpath.kind !== 'construction' && isOutlinePath(doc, subpath)) continue;
    centres.push(flattenSubpath(subpath).points);
  }
  return centres;
}

export interface CheckBundle {
  warnings: BuildWarning[];
  holes: BuildHole[];
  metrics: (StripMetrics | null)[];
}

export function collectChecks(
  doc: ProjectDoc,
  holes: BuildHole[],
  metrics: (StripMetrics | null)[],
): BuildWarning[] {
  const warnings: BuildWarning[] = [];
  const add = (
    code: string,
    severity: BuildWarning['severity'],
    message: string,
    target?: WarningTarget,
  ) => {
    warnings.push({ code, severity, message, target });
  };
  const channelWidth =
    doc.base.channelWidthMode === 'auto'
      ? doc.tape.width + doc.tape.channelClearance * 2
      : doc.base.channelWidth;

  if (doc.subpaths.length === 0) {
    add('noPath', 'warning', 'No path. Add an SVG path or draw one.');
    return warnings;
  }
  for (const subpath of doc.subpaths) {
    if (subpath.nodes.length < 2) {
      add('emptyPath', 'error', 'A subpath has no drawable segments.', {
        kind: 'path',
        id: subpath.id,
      });
    }
  }
  if (!doc.stripAutoSplit && doc.subpaths.length > 1) {
    const bands = bandsFromSubpaths(
      doc.subpaths.filter((subpath) => subpath.kind !== 'construction'),
      channelWidth,
      0.2,
    );
    if (findStripOverlaps(bands).length > 0) {
      add(
        'stripIntersections',
        'warning',
        'LED strips intersect. Enable auto-split or adjust the paths.',
        { kind: 'settings', tab: 'tape' },
      );
    }
  }
  if (doc.base.method === 'stroke') {
    const wall = (doc.base.strokeWidth - channelWidth) / 2;
    if (wall <= 0) {
      add('channelTooWide', 'error', 'Channel is wider than the base band.', {
        kind: 'settings',
        tab: 'model',
      });
    } else if (doc.frame.enabled && wall < doc.frame.thickness + 1) {
      add(
        'channelTooWide',
        'warning',
        'The channel leaves very little material near the frame walls.',
        { kind: 'settings', tab: 'model' },
      );
    }
  }
  if (doc.base.thickness - doc.base.channelDepth < 1.2) {
    add('thinBottom', 'warning', 'Less than 1.2 mm of material is left under the channel.', {
      kind: 'settings',
      tab: 'model',
    });
  }
  if (doc.tape.holeDiameter > channelWidth + 1e-6) {
    add('holeTooBig', 'warning', 'The wire hole is wider than the LED channel.', {
      kind: 'settings',
      tab: 'tape',
    });
  }
  if (doc.cut.enabled && doc.cut.cuts.length > 0) {
    for (const cut of doc.cut.cuts) {
      const dx = cut.b.x - cut.a.x;
      const dy = cut.b.y - cut.a.y;
      const length = Math.hypot(dx, dy);
      if (length < 1e-6) continue;
      for (const hole of holes) {
        const distance =
          Math.abs(dx * (hole.y - cut.a.y) - dy * (hole.x - cut.a.x)) / length;
        if (distance < doc.tape.holeDiameter / 2 + 1.5) {
          add(
            'cutHole',
            'warning',
            `Cut passes ${distance.toFixed(1)} mm from the wire hole at ${hole.x.toFixed(1)}, ${hole.y.toFixed(1)}.`,
            { kind: 'cut', id: cut.id },
          );
        }
      }
    }
  }
  if (doc.tape.holeDiameter > 0) {
    for (const hole of holes) {
      let outside = false;
      let inGroove = false;
      if (doc.base.method === 'rect') {
        const width = doc.base.followWorkArea ? doc.workArea.width : doc.base.rectWidth;
        const height = doc.base.followWorkArea ? doc.workArea.height : doc.base.rectHeight;
        outside = Math.abs(hole.x) > width / 2 || Math.abs(hole.y) > height / 2;
        const edgeDistance = Math.min(width / 2 - Math.abs(hole.x), height / 2 - Math.abs(hole.y));
        inGroove = doc.frame.enabled && edgeDistance < doc.frame.edgeLip + doc.frame.thickness;
      } else if (doc.base.method === 'stroke') {
        // The plate is a band around the tape: an outline hole is measured to the
        // runs, a centre hole to the drawn paths.
        const owner = doc.subpaths.find((sp) => sp.id === hole.subpathId);
        const distance =
          owner && isOutlinePath(doc, owner)
            ? Math.min(
                ...baseStrokeCentres(doc).map((points) => distanceToPolyline(points, hole)),
              )
            : distanceToPaths(doc.subpaths, hole);
        outside = distance > doc.base.strokeWidth / 2;
        inGroove =
          doc.frame.enabled &&
          doc.base.strokeWidth / 2 - distance < doc.frame.edgeLip + doc.frame.thickness;
      } else {
        const closed = doc.subpaths.filter((sp) => sp.closed);
        outside =
          closed.length > 0 &&
          !closed.some((sp) => pointInRing(flattenSubpath(sp).points, hole));
      }
      const holeTarget: WarningTarget = { kind: 'path', id: hole.subpathId };
      if (outside) {
        add(
          'holeOutside',
          'warning',
          `Wire hole at ${hole.x.toFixed(1)}, ${hole.y.toFixed(1)} is outside the base.`,
          holeTarget,
        );
      }
      if (inGroove) {
        add('holeInGroove', 'warning', 'A wire hole intersects the frame glue groove.', holeTarget);
      }
    }
  }

  const outlinePaths = doc.subpaths.filter((subpath) => isOutlinePath(doc, subpath));
  if (outlinePaths.length > 0) {
    add(
      'pitchNotApplicable',
      'info',
      'Outline routing is on: tape follows the outline of the paths, so the cut pitch does not apply.',
      { kind: 'settings', tab: 'tape' },
    );
  }
  for (let i = 0; i < doc.subpaths.length; i += 1) {
    const subpath = doc.subpaths[i];
    if (subpath.kind === 'construction' || isOutlinePath(doc, subpath)) continue;
    const strip = metrics[i];
    if (!strip || strip.length < 1e-6) continue;
    if (!strip.fits) {
      add(
        'notMultiple',
        'warning',
        `Subpath ${i + 1}: length ${strip.length.toFixed(2)} mm is not a multiple of ${strip.pitch} mm (Δ ${strip.remainder.toFixed(2)} mm).`,
        { kind: 'path', id: subpath.id },
      );
    }
    for (const mark of strip.marks) {
      for (const bend of strip.bends) {
        let d = Math.abs(mark.at - bend.at);
        if (subpath.closed) d = Math.min(d, strip.length - d);
        if (d < 5) {
          add('cutNearBend', 'warning', `A cut mark is ${d.toFixed(1)} mm from a bend.`, {
            kind: 'path',
            id: subpath.id,
          });
          break;
        }
      }
    }
  }

  const bounds = boundsOfSubpaths(doc.subpaths);
  if (bounds) {
    // An outline tape sits further out than the path that produced it.
    const outlinePad = outlinePaths.reduce(
      (best, subpath) => Math.max(best, pathOutlineSize(doc, subpath) + doc.tape.width / 2),
      0,
    );
    const pad =
      Math.max(doc.base.method === 'stroke' ? doc.base.strokeWidth / 2 : 0, outlinePad);
    const halfW = doc.workArea.width / 2;
    const halfH = doc.workArea.height / 2;
    if (
      bounds.minX - pad < -halfW - 0.01 ||
      bounds.maxX + pad > halfW + 0.01 ||
      bounds.minY - pad < -halfH - 0.01 ||
      bounds.maxY + pad > halfH + 0.01
    ) {
      add('outsideArea', 'info', 'The path or base extends outside the work area.', {
        kind: 'settings',
        tab: 'workArea',
      });
    }
  }
  if (!doc.frame.enabled) {
    add('frameOff', 'info', 'Frame is disabled; there is no wiring cavity.', {
      kind: 'settings',
      tab: 'model',
    });
  } else {
    const innerWidth = doc.workArea.width - 2 * (doc.frame.edgeLip + doc.frame.thickness);
    const innerHeight = doc.workArea.height - 2 * (doc.frame.edgeLip + doc.frame.thickness);
    if (Math.min(innerWidth, innerHeight) < 40) {
      add('cavitySmall', 'info', 'The frame cavity is small; check that the power supply fits.', {
        kind: 'settings',
        tab: 'model',
      });
    }
  }
  const unique = new Map<string, BuildWarning>();
  for (const warning of warnings) {
    const key = `${warning.code}:${warning.message}`;
    if (!unique.has(key)) unique.set(key, warning);
  }
  return Array.from(unique.values());
}
