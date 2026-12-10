import { useEffect, useRef } from 'react';
import type { ProjectDoc } from '../types/project';
import { useProjectStore } from '../store/projectStore';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { usePlanStore } from '../store/planStore';
import { geometryClient } from './client';
import { docRevision, seedRevision } from './plan';

/** Document slices the worker reads; anything else (rulers, reference, name) does not. */
type ModelInput = Pick<
  ProjectDoc,
  'workArea' | 'tape' | 'base' | 'frame' | 'cut' | 'subpaths' | 'groups'
>;

const SLICES: (keyof ModelInput)[] = [
  'workArea',
  'tape',
  'base',
  'frame',
  'cut',
  'subpaths',
  'groups',
];

const modelInput = (doc: ProjectDoc): ModelInput => ({
  workArea: doc.workArea,
  tape: doc.tape,
  base: doc.base,
  frame: doc.frame,
  cut: doc.cut,
  subpaths: doc.subpaths,
  groups: doc.groups,
});

/** Immer keeps untouched slices identical, so a reference check is enough. */
function sameInput(a: ModelInput, b: ModelInput | null): boolean {
  return !!b && SLICES.every((key) => a[key] === b[key]);
}

/**
 * Pushes the document to the worker: the 2D plan always, the 3D build in 3D mode.
 * Both queues keep only the freshest revision, so edits never pile up.
 */
export function useModelBuild(): void {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const dragging = useUIStore((state) => state.dragging);
  const setOcctReady = useModelStore((state) => state.setOcctReady);
  const setError = useModelStore((state) => state.setError);
  const plannedInput = useRef<ModelInput | null>(null);
  const builtInput = useRef<ModelInput | null>(null);

  useEffect(() => {
    let cancelled = false;
    geometryClient
      .init()
      .then(() => {
        if (!cancelled) setOcctReady(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setError(error instanceof Error ? error.message : 'OCCT initialization failed');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [setError, setOcctReady]);

  useEffect(() => {
    // Dragging a ruler or fading the reference changes no geometry: the plan stays.
    const input = modelInput(doc);
    if (sameInput(input, plannedInput.current)) return;
    plannedInput.current = input;
    // The plan queue keeps only the freshest revision and it is cheap enough to follow
    // a drag, so the 2D preview stays live instead of freezing until the release.
    // The stores ignore a plan older than the one they show, so the revision counter
    // has to start above it (a hot reload would otherwise restart it at 1).
    seedRevision(
      Math.max(
        usePlanStore.getState().plan?.revision ?? 0,
        useModelStore.getState().buildRevision ?? 0,
      ),
    );
    geometryClient.requestPlan(doc, docRevision(doc));
  }, [doc]);

  useEffect(() => {
    if (dragging || mode === '2d') {
      useModelStore.getState().setBuilding(false);
      return;
    }
    const input = modelInput(doc);
    if (sameInput(input, builtInput.current)) return;
    builtInput.current = input;
    geometryClient.requestBuild(doc, docRevision(doc));
  }, [doc, mode, dragging]);
}

/** Build the current document if the cached model is stale (used before export). */
export async function ensureModelBuilt(doc: ProjectDoc): Promise<void> {
  await geometryClient.buildNow(doc, docRevision(doc));
}
