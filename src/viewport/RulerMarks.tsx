import { Html } from '@react-three/drei';
import { Line } from './FatLine';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import type { RulerLine, Vec2 } from '../types/project';
import { rulerLength } from '../lib/ruler';

const RULER_COLOR = '#f2c14e';
const RULER_SELECTED = '#2ee6c5';

function circlePoints(x: number, y: number, radius: number, z: number): [number, number, number][] {
  const points: [number, number, number][] = [];
  const segments = 16;
  for (let index = 0; index <= segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    points.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z]);
  }
  return points;
}

function tickPoints(a: Vec2, b: Vec2, at: number, size: number, z: number): [number, number, number][] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = (-dy / length) * size;
  const ny = (dx / length) * size;
  const cx = a.x + dx * at;
  const cy = a.y + dy * at;
  return [
    [cx + nx, cy + ny, z],
    [cx - nx, cy - ny, z],
  ];
}

function RulerLabel({ ruler, z }: { ruler: Pick<RulerLine, 'a' | 'b'>; z: number }) {
  const dx = ruler.b.x - ruler.a.x;
  const dy = ruler.b.y - ruler.a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  const mid = { x: (ruler.a.x + ruler.b.x) / 2, y: (ruler.a.y + ruler.b.y) / 2 };
  return (
    <Html
      position={[mid.x + nx * 7, mid.y + ny * 7, z]}
      center
      zIndexRange={[20, 0]}
      style={{ pointerEvents: 'none' }}
    >
      <span className="ruler-label">{rulerLength(ruler).toFixed(1)} mm</span>
    </Html>
  );
}

/** Rulers drawn in the 2D view, plus the one being drawn. */
export function RulerMarks({ draft }: { draft: { a: Vec2; b: Vec2 } | null }) {
  const rulers = useProjectStore((state) => state.doc.rulers);
  const thickness = useProjectStore((state) => state.doc.base.thickness);
  const selectedRulerId = useUIStore((state) => state.selectedRulerId);
  const mode = useUIStore((state) => state.mode);
  const visible = useProjectStore((state) => state.doc.view.layers.rulers);
  if (mode !== '2d' || !visible) return null;
  const z = thickness + 0.36;

  return (
    <group>
      {rulers.map((ruler) => {
        const selected = ruler.id === selectedRulerId;
        const color = selected ? RULER_SELECTED : RULER_COLOR;
        return (
          <group key={ruler.id}>
            <Line
              points={[
                [ruler.a.x, ruler.a.y, z],
                [ruler.b.x, ruler.b.y, z],
              ]}
              color={color}
              lineWidth={selected ? 2.2 : 1.4}
              depthTest={false}
              renderOrder={26}
            />
            <Line
              points={tickPoints(ruler.a, ruler.b, 0, 4, z)}
              color={color}
              lineWidth={selected ? 2 : 1.4}
              depthTest={false}
              renderOrder={26}
            />
            <Line
              points={tickPoints(ruler.a, ruler.b, 1, 4, z)}
              color={color}
              lineWidth={selected ? 2 : 1.4}
              depthTest={false}
              renderOrder={26}
            />
            {selected
              ? [ruler.a, ruler.b].map((point, index) => (
                  <Line
                    key={`${ruler.id}-end-${index}`}
                    points={circlePoints(point.x, point.y, 3.4, z + 0.02)}
                    color={RULER_SELECTED}
                    lineWidth={2.2}
                    depthTest={false}
                    renderOrder={29}
                  />
                ))
              : null}
            <RulerLabel ruler={ruler} z={z} />
          </group>
        );
      })}
      {draft ? (
        <group>
          <Line
            points={[
              [draft.a.x, draft.a.y, z],
              [draft.b.x, draft.b.y, z],
            ]}
            color={RULER_COLOR}
            lineWidth={1.4}
            dashed
            dashSize={3}
            gapSize={2}
            depthTest={false}
            renderOrder={28}
          />
          <RulerLabel ruler={draft} z={z} />
        </group>
      ) : null}
    </group>
  );
}
