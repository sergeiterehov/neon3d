import { useEffect } from 'react';
import type { ProjectDoc } from '../types/project';
import { useProjectStore } from '../store/projectStore';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { geometryClient } from './client';
import { docRevision } from './plan';

/**
 * Pushes the document to the worker: the 2D plan always, the 3D build in 3D mode.
 * Both queues keep only the freshest revision, so edits never pile up.
 */
export function useModelBuild(): void {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const setOcctReady = useModelStore((state) => state.setOcctReady);
  const setError = useModelStore((state) => state.setError);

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
    geometryClient.requestPlan(doc, docRevision(doc));
  }, [doc]);

  useEffect(() => {
    if (mode === '2d') {
      useModelStore.getState().setBuilding(false);
      return;
    }
    geometryClient.requestBuild(doc, docRevision(doc));
  }, [doc, mode]);
}

/** Build the current document if the cached model is stale (used before export). */
export async function ensureModelBuilt(doc: ProjectDoc): Promise<void> {
  await geometryClient.buildNow(doc, docRevision(doc));
}
