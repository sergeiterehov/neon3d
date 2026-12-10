import { GizmoHelper, GizmoViewport, OrthographicCamera } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useComputedColorScheme } from '@mantine/core';
import { useModelStore } from '../store/modelStore';
import { useProjectStore } from '../store/projectStore';
import { DEFAULT_BASE_COLOR, DEFAULT_FRAME_COLOR } from '../path/colors';
import { useUIStore } from '../store/uiStore';
import { CameraRig } from './CameraRig';
import { ModelMesh } from './ModelMesh';
import { ReferencePlane } from './ReferencePlane';
import { WorkAreaGuides } from './WorkAreaGuides';
import { SceneGrid } from './SceneGrid';
import { CutMarks } from './CutMarks';
import { HoleMarkers } from './HoleMarkers';
import { PathEditor } from './PathEditor';
import { TwoDGeometry } from './TwoDGeometry';
import { LedGlow } from './LedGlow';
import { CutPieces } from './CutPieces';
import { CutEditor } from './CutEditor';

export function Scene() {
  const scheme = useComputedColorScheme('dark');
  const base = useModelStore((state) => state.base);
  const frame = useModelStore((state) => state.frame);
  const pieces = useModelStore((state) => state.pieces);
  const jointParts = useModelStore((state) => state.jointParts);
  const cutEnabled = useProjectStore((state) => state.doc.cut.enabled);
  const baseDisplay = useUIStore((state) => state.baseDisplay);
  const frameDisplay = useUIStore((state) => state.frameDisplay);
  const showEdges = useUIStore((state) => state.showEdges);
  const showBase = useUIStore((state) => state.show.base);
  const showFrame = useUIStore((state) => state.show.frame);
  const showGlow = useUIStore((state) => state.show.glow);
  // Without the tape there is nothing to glow.
  const showTape = useUIStore((state) => state.show.tape);
  const explode = useUIStore((state) => state.explode);
  const mode = useUIStore((state) => state.mode);
  const modelOpacity = useUIStore((state) => state.modelOpacity);
  const frameDepth = useProjectStore((state) => state.doc.frame.depth);

  const dark = scheme === 'dark';
  const doc = useProjectStore((state) => state.doc);
  const baseColor =
    doc.base.color ?? (dark ? DEFAULT_BASE_COLOR : '#b9c7d4');
  // The frame follows the base colour unless it has one of its own.
  const frameColor =
    doc.frame.color ?? doc.base.color ?? (dark ? DEFAULT_FRAME_COLOR : '#d9b381');
  const edgeColor = dark ? '#141a21' : '#5b6774';
  const background = dark ? '#0d1117' : '#f2f4f6';
  const explodeOffset = -explode * Math.max(20, frameDepth + 18);

  return (
    <>
      <OrthographicCamera makeDefault position={[0, 0, 1200]} near={0.1} far={10000} />
      <color attach="background" args={[background]} />
      <ambientLight intensity={dark ? 0.9 : 1.25} />
      <directionalLight position={[600, 700, 1000]} intensity={dark ? 1.6 : 1.9} />
      <directionalLight position={[-700, -500, 600]} intensity={0.35} />
      <directionalLight position={[0, 0, -800]} intensity={0.2} />
      <SceneGrid />
      <WorkAreaGuides />
      <ReferencePlane />
      <TwoDGeometry />
      <CutEditor />
      {mode === '3d' && cutEnabled && pieces && pieces.length > 0 ? (
        <CutPieces
          pieces={pieces}
          jointParts={jointParts ?? []}
          baseColor={baseColor}
          frameColor={frameColor}
          plateColor="#d8b36a"
          edgeColor={edgeColor}
          showEdges={showEdges}
          opacity={modelOpacity}
          showBase={showBase}
          showFrame={showFrame}
          baseDisplay={baseDisplay}
          frameDisplay={frameDisplay}
        />
      ) : (
        <>
          {mode === '3d' && showBase ? (
            <ModelMesh
              data={base}
              color={baseColor}
              edgeColor={edgeColor}
              display={baseDisplay}
              showEdges={showEdges}
              opacity={modelOpacity}
            />
          ) : null}
          {mode === '3d' && showFrame ? (
            <ModelMesh
              data={frame}
              color={frameColor}
              edgeColor={edgeColor}
              display={frameDisplay}
              offsetZ={explodeOffset}
              showEdges={showEdges}
              opacity={modelOpacity}
            />
          ) : null}
        </>
      )}
      <LedGlow />
      <CutMarks />
      <HoleMarkers />
      <PathEditor />
      {showGlow && showTape && mode === '3d' ? (
        <EffectComposer multisampling={0}>
          <Bloom
            mipmapBlur
            intensity={2.1}
            luminanceThreshold={0.55}
            luminanceSmoothing={0.2}
            radius={0.85}
          />
        </EffectComposer>
      ) : null}
      <CameraRig />
      <GizmoHelper alignment="bottom-right" margin={[74, 74]}>
        <GizmoViewport
          axisColors={['#e05252', '#52b788', '#4c8bf5']}
          labelColor="#ffffff"
          hideNegativeAxes
        />
      </GizmoHelper>
    </>
  );
}
