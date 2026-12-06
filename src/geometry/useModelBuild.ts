import { useEffect, useMemo } from 'react';
import type { ProjectDoc } from '../types/project';
import { useProjectStore } from '../store/projectStore';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { geometryClient } from './client';
import { createBuildRequest, geometryRequestKey } from './request';

export function useModelBuild(): void {
  const doc = useProjectStore((state) => state.doc);
  const mode = useUIStore((state) => state.mode);
  const request = useMemo(() => createBuildRequest(doc), [doc]);
  const key = useMemo(() => geometryRequestKey(request), [request]);
  const setOcctReady = useModelStore((state) => state.setOcctReady);
  const setBuilding = useModelStore((state) => state.setBuilding);
  const setResult = useModelStore((state) => state.setResult);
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
    if (mode === '2d') {
      setBuilding(false);
      return;
    }
    const canBuild = request.paths.length > 0 || request.base.method === 'rect';
    if (!canBuild) {
      useModelStore.getState().setResult({
        base: undefined,
        frame: undefined,
        stats: undefined,
        warnings: [],
        key,
      });
      return;
    }
    let cancelled = false;
    setBuilding(true);
    const timer = window.setTimeout(async () => {
      try {
        const payload = await geometryClient.build(request);
        if (cancelled) return;
        setResult({ ...payload, key });
      } catch (error) {
        if (cancelled) return;
        setError(error instanceof Error ? error.message : 'Model build failed');
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, mode, request, setBuilding, setError, setResult]);
}

/** Build the current document if the cached model is stale (used before export). */
export async function ensureModelBuilt(doc: ProjectDoc): Promise<void> {
  const request = createBuildRequest(doc);
  const key = geometryRequestKey(request);
  const model = useModelStore.getState();
  if (model.buildKey === key) return;
  if (request.paths.length === 0 && request.base.method !== 'rect') {
    throw new Error('Nothing to build');
  }
  model.setBuilding(true);
  try {
    const payload = await geometryClient.build(request);
    useModelStore.getState().setResult({ ...payload, key });
  } catch (error) {
    useModelStore
      .getState()
      .setError(error instanceof Error ? error.message : 'Model build failed');
    throw error;
  }
}
