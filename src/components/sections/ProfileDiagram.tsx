import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../../store/projectStore';

export function ProfileDiagram() {
  const { t } = useTranslation();
  const doc = useProjectStore((state) => state.doc);
  const { base, frame, tape } = doc;
  const channelWidth =
    base.channelWidthMode === 'auto' ? tape.width + tape.channelClearance * 2 : base.channelWidth;
  const width =
    base.method === 'stroke'
      ? Math.max(base.strokeWidth, 30)
      : Math.max(channelWidth + 2 * (frame.edgeLip + frame.thickness + 6), 45);
  const T = Math.max(0.5, base.thickness);
  const Dc = Math.max(0.1, Math.min(base.channelDepth, T));
  const frameOn = frame.enabled;
  const depth = frameOn ? Math.max(0, frame.depth) : 0;
  const lap = frameOn ? Math.max(0, Math.min(frame.lapDepth, T - Dc - 0.2)) : 0;
  const ft = Math.max(0.5, frame.thickness);
  const lip = Math.max(0, frame.edgeLip);
  const gap = Math.max(0, frame.glueGap);
  const grooveW = ft + gap * 2;
  const half = width / 2;
  const grooveOuter = Math.min(lip, half - 2);
  const grooveInner = Math.min(grooveOuter + grooveW, half - 1);
  const totalZ = T + depth;
  const boxW = 340;
  const boxH = 168;
  const scale = Math.min((boxW - 34) / width, (boxH - 46) / Math.max(totalZ, 1));
  const cx = boxW / 2;
  const bottomY = boxH - 22 - depth * scale;
  const x = (value: number) => cx + value * scale;
  const y = (value: number) => bottomY - value * scale;
  const hw = channelWidth / 2;

  const basePoints: [number, number][] = [
    [-half, T],
    [-hw, T],
    [-hw, T - Dc],
    [hw, T - Dc],
    [hw, T],
    [half, T],
    [half, 0],
  ];
  if (lap > 0.01) {
    basePoints.push(
      [half - grooveOuter, 0],
      [half - grooveOuter, lap],
      [half - grooveInner, lap],
      [half - grooveInner, 0],
    );
  }
  basePoints.push([-half + (lap > 0.01 ? grooveInner : 0), 0]);
  if (lap > 0.01) {
    basePoints.push(
      [-half + grooveInner, lap],
      [-half + grooveOuter, lap],
      [-half + grooveOuter, 0],
    );
  }
  basePoints.push([-half, 0]);
  const basePath =
    basePoints
      .map(([px, pz], index) => `${index === 0 ? 'M' : 'L'} ${x(px).toFixed(1)} ${y(pz).toFixed(1)}`)
      .join(' ') + ' Z';

  const frameRect = (side: -1 | 1) => {
    const outer = side * (half - grooveOuter - gap);
    const inner = side * (half - grooveOuter - gap - ft);
    const left = Math.min(x(outer), x(inner));
    const right = Math.max(x(outer), x(inner));
    const top = y(lap);
    const bottom = y(-depth);
    return (
      <rect
        key={side}
        x={left}
        y={top}
        width={Math.max(1, right - left)}
        height={Math.max(1, bottom - top)}
        rx={1}
        fill="var(--mantine-color-orange-5)"
        fillOpacity={0.45}
        stroke="var(--mantine-color-orange-5)"
        strokeWidth={0.8}
      />
    );
  };

  const holeHalf = Math.min(tape.holeDiameter / 2, hw - 0.5);
  const dashed = {
    stroke: 'var(--mantine-color-gray-4)',
    strokeWidth: 0.7,
    strokeDasharray: '2 2',
    fill: 'none',
  };

  return (
    <svg
      viewBox={`0 0 ${boxW} ${boxH}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
      role="img"
      aria-label={t('profile.title')}
    >
      {frameOn ? (
        <>
          {frameRect(-1)}
          {frameRect(1)}
        </>
      ) : null}
      <path
        d={basePath}
        fill="var(--mantine-color-teal-5)"
        fillOpacity={0.32}
        stroke="var(--mantine-color-teal-5)"
        strokeWidth={1}
      />
      {tape.holeDiameter > 0.1 && holeHalf > 0.1 ? (
        <>
          <line x1={x(-holeHalf)} y1={y(T - Dc)} x2={x(-holeHalf)} y2={y(0)} style={dashed} />
          <line x1={x(holeHalf)} y1={y(T - Dc)} x2={x(holeHalf)} y2={y(0)} style={dashed} />
          <ellipse
            cx={x(0)}
            cy={y(0)}
            rx={Math.max(1.5, holeHalf * scale)}
            ry={1.6}
            fill="none"
            stroke="var(--mantine-color-gray-4)"
            strokeWidth={0.7}
            strokeDasharray="2 2"
          />
        </>
      ) : null}
      <text x={x(0)} y={y(T) - 4} textAnchor="middle" fontSize={7} fill="var(--mantine-color-teal-4)">
        {t('profile.channel')}
      </text>
      <text
        x={x(0)}
        y={y(0) + 12}
        textAnchor="middle"
        fontSize={6.5}
        fill="var(--mantine-color-dimmed)"
      >
        Ø {tape.holeDiameter.toFixed(1)}
      </text>
      <text
        x={x(-half) + 3}
        y={y(T / 2)}
        fontSize={6.5}
        fill="var(--mantine-color-dimmed)"
      >
        {t('profile.plate')} {T.toFixed(1)}
      </text>
      <text
        x={x(0)}
        y={y(T - Dc / 2) + 2}
        textAnchor="middle"
        fontSize={6.5}
        fill="var(--mantine-color-dimmed)"
      >
        {channelWidth.toFixed(1)}
      </text>
      {frameOn ? (
        <>
          <text
            x={x(half) - 3}
            y={y(-depth / 2)}
            textAnchor="end"
            fontSize={6.5}
            fill="var(--mantine-color-orange-4)"
          >
            {t('profile.frame')} {depth.toFixed(1)}
          </text>
          <text
            x={x(-half) + 3}
            y={y(-depth) - 4}
            fontSize={6.5}
            fill="var(--mantine-color-dimmed)"
          >
            {t('profile.depth')} {depth.toFixed(1)} mm
          </text>
        </>
      ) : null}
    </svg>
  );
}
