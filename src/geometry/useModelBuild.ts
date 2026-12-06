import { useEffect, useMemo, useRef } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useModelStore } from '../store/modelStore';
import { geometryClient } from './client';
import { createBuildRequest, geometryRequestKey } from './request';

export function useModelBuild(): void {
  const doc = useProjectStore((state) => state.doc);
  const request = useMemo(() => createBuildRequest(doc), [doc]);
  const key = useMemo(() => geometryRequestKey(request), [request]);
  const latestKey = useRef(key);
  const requestRef = useRef(request);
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
        const payload = await geometryClient.build(requestRef.current);
        if (cancelled || latestKey.current !== key) return;
        setResult({ ...payload, key });
      } catch (error) {
        if (cancelled || latestKey.current !== key) return;
        setError(error instanceof Error ? error.message : 'Model build failed');
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, request.paths.length, request.base.method, setBuilding, setError, setResult]);
}
