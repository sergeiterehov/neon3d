import { useMemo } from 'react';
import type { JointPartPayload, PiecePayload } from '../geometry/types';
import { pieceBedFit } from '../geometry/pieces';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { ModelMesh } from './ModelMesh';

interface CutPiecesProps {
  pieces: PiecePayload[];
  jointParts: JointPartPayload[];
  baseColor: string;
  frameColor: string;
  plateColor: string;
  edgeColor: string;
  showEdges: boolean;
  opacity: number;
  showBase: boolean;
  showFrame: boolean;
  baseDisplay: 'solid' | 'ghost' | 'hidden';
  frameDisplay: 'solid' | 'ghost' | 'hidden';
}

export function CutPieces({
  pieces,
  jointParts,
  baseColor,
  frameColor,
  plateColor,
  edgeColor,
  showEdges,
  opacity,
  showBase,
  showFrame,
  baseDisplay,
  frameDisplay,
}: CutPiecesProps) {
  const explode = useProjectStore((state) => state.doc.view.explode);
  const selectedPiece = useUIStore((state) => state.selectedPiece);
  const printer = useProjectStore((state) => state.doc.cut.printer);

  const centers = useMemo(() => {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const piece of pieces) {
      if (!piece.bbox) continue;
      minX = Math.min(minX, piece.bbox.min[0]);
      minY = Math.min(minY, piece.bbox.min[1]);
      maxX = Math.max(maxX, piece.bbox.max[0]);
      maxY = Math.max(maxY, piece.bbox.max[1]);
    }
    const modelCenter = {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
    };
    return pieces.map((piece) => {
      if (!piece.bbox) return { x: 0, y: 0 };
      const center = {
        x: (piece.bbox.min[0] + piece.bbox.max[0]) / 2,
        y: (piece.bbox.min[1] + piece.bbox.max[1]) / 2,
      };
      return {
        x: (center.x - modelCenter.x) * explode * 0.6,
        y: (center.y - modelCenter.y) * explode * 0.6,
      };
    });
  }, [pieces, explode]);

  return (
    <>
      {pieces.map((piece, index) => {
        const offset = centers[index] ?? { x: 0, y: 0 };
        const selected = piece.id === selectedPiece;
        const oversized = !pieceBedFit(piece, printer).fits;
        const highlight = selected || oversized;
        const highlightColor = selected ? '#2ee6c5' : '#ff4d4d';
        const highlightIntensity = selected ? 0.35 : 0.6;
        return (
          <group key={piece.id} position={[offset.x, offset.y, 0]}>
            {showBase ? (
              <ModelMesh
                data={piece.base}
                color={baseColor}
                edgeColor={edgeColor}
                display={baseDisplay}
                showEdges={showEdges}
                opacity={opacity}
                highlight={highlight}
                highlightColor={highlightColor}
                highlightIntensity={highlightIntensity}
              />
            ) : null}
            {showFrame ? (
              <ModelMesh
                data={piece.frame}
                color={frameColor}
                edgeColor={edgeColor}
                display={frameDisplay}
                showEdges={showEdges}
                opacity={opacity}
                highlight={highlight}
                highlightColor={highlightColor}
                highlightIntensity={highlightIntensity}
              />
            ) : null}
          </group>
        );
      })}
      {jointParts.map((part) => (
        <ModelMesh
          key={part.id}
          data={part.mesh}
          color={plateColor}
          edgeColor={edgeColor}
          display="solid"
          showEdges={showEdges}
          opacity={opacity}
        />
      ))}
    </>
  );
}
