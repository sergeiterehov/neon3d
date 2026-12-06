import { useTranslation } from 'react-i18next';
import type { StripMetrics } from '../path/strip';

export function StripRuler({ metrics }: { metrics: StripMetrics }) {
  const { t } = useTranslation();
  const width = 300;
  const height = 56;
  const pad = 12;
  const y = 30;
  const length = metrics.length;
  const usable = width - pad * 2;
  const sx = (at: number) => pad + (length > 0 ? (at / length) * usable : 0);
  const cutCount = metrics.marks.length;

  return (
    <svg
      className="strip-ruler"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={t('strip.ruler')}
    >
      <rect x={pad} y={y - 5} width={usable} height={10} rx={4} fill="var(--mantine-color-teal-5)" fillOpacity={0.14} stroke="var(--mantine-color-teal-6)" strokeOpacity={0.45} strokeWidth={0.8} />
      {length > 0
        ? metrics.marks.map((mark) => (
            <g key={`${mark.kind}-${mark.at}`}>
              <line
                x1={sx(mark.at)}
                y1={y - 8}
                x2={sx(mark.at)}
                y2={y + 8}
                stroke={mark.kind === 'seam' ? 'var(--mantine-color-teal-3)' : 'var(--mantine-color-orange-4)'}
                strokeWidth={mark.kind === 'seam' ? 1.8 : 1}
                strokeOpacity={mark.kind === 'seam' ? 1 : 0.85}
              >
                <title>{`${mark.kind === 'seam' ? t('strip.seam') : t('strip.cutMarks')}: ${mark.at.toFixed(2)} mm`}</title>
              </line>
            </g>
          ))
        : null}
      {length > 0
        ? metrics.bends.map((bend) => (
            <g key={`bend-${bend.nodeIndex}`}>
              <path
                d={`M ${sx(bend.at)} ${y - 13} l 3.2 5 l -6.4 0 Z`}
                fill="var(--mantine-color-yellow-5)"
                fillOpacity={0.9}
              >
                <title>{`${t('strip.bends')}: ${bend.at.toFixed(2)} mm · ${bend.angle.toFixed(0)}°`}</title>
              </path>
            </g>
          ))
        : null}
      <text x={pad} y={height - 4} fontSize={7} fill="var(--mantine-color-dimmed)">
        0
      </text>
      <text x={width - pad} y={height - 4} fontSize={7} textAnchor="end" fill="var(--mantine-color-dimmed)">
        {length.toFixed(1)} mm
      </text>
      <text x={width / 2} y={12} fontSize={7} textAnchor="middle" fill="var(--mantine-color-dimmed)">
        {t('strip.cutMarks')}: {cutCount} · {t('strip.bends')}: {metrics.bends.length}
      </text>
    </svg>
  );
}
