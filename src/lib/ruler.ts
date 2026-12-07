import type { RulerLine } from '../types/project';

export function rulerLength(ruler: Pick<RulerLine, 'a' | 'b'>): number {
  return Math.hypot(ruler.b.x - ruler.a.x, ruler.b.y - ruler.a.y);
}
