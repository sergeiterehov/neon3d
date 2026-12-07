import type { ProjectDoc } from '../types/project';
import { useModelStore } from '../store/modelStore';
import { usePlanStore } from '../store/planStore';
import type { PlanPayload } from './plan';
import type { BuildPayload, WorkerRequest, WorkerResponse } from './types';

type Pending =
  | { kind: 'build'; reject: (error: Error) => void }
  | { kind: 'plan'; reject: (error: Error) => void }
  | { kind: 'export'; resolve: (buffer: ArrayBuffer) => void; reject: (error: Error) => void };

interface Job {
  doc: ProjectDoc;
  revision: number;
}

interface Waiter {
  revision: number;
  resolve: () => void;
  reject: (error: Error) => void;
}

/** The worker only needs the model inputs, not the reference bitmap. */
function stripReference(doc: ProjectDoc): ProjectDoc {
  if (!doc.reference.dataUrl) return doc;
  const reference = { ...doc.reference };
  delete reference.dataUrl;
  delete reference.fileName;
  return { ...doc, reference };
}

class GeometryClient {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private readyResolver: (() => void) | null = null;
  private pending = new Map<number, Pending>();
  private sequence = 0;
  private planJob: Job | null = null;
  private planBusy = false;
  private planResolver: ((payload: PlanPayload) => void) | null = null;
  private buildJob: Job | null = null;
  private buildBusy = false;
  private buildResolver: ((payload: BuildPayload) => void) | null = null;
  private waiters: Waiter[] = [];

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === 'ready') {
        this.readyResolver?.();
        this.readyResolver = null;
        return;
      }
      if (message.type === 'build-progress') {
        useModelStore
          .getState()
          .applyProgress(message.revision, message.payload, message.percent);
        return;
      }
      const pending = this.pending.get(message.requestId);
      if (!pending) return;
      this.pending.delete(message.requestId);
      if (message.type === 'build-result' && pending.kind === 'build') {
        this.buildResolver?.(message.payload);
        this.buildResolver = null;
      } else if (message.type === 'plan-result' && pending.kind === 'plan') {
        this.planResolver?.(message.payload);
        this.planResolver = null;
      } else if (message.type === 'export-result' && pending.kind === 'export') {
        pending.resolve(message.buffer);
      } else if (message.type === 'build-error') {
        pending.reject(new Error(message.message));
        if (pending.kind === 'build' && this.buildResolver) this.buildResolver = null;
        if (pending.kind === 'plan' && this.planResolver) this.planResolver = null;
        const error = new Error(message.message);
        for (const waiter of this.waiters.splice(0)) waiter.reject(error);
      } else if (message.type === 'export-error') {
        pending.reject(new Error(message.message));
      }
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || 'Geometry worker crashed');
      for (const pending of this.pending.values()) pending.reject(error);
      for (const waiter of this.waiters.splice(0)) waiter.reject(error);
      this.pending.clear();
      this.initPromise = null;
      this.readyResolver = null;
      this.worker = null;
    };
    this.worker = worker;
    return worker;
  }

  init(): Promise<void> {
    if (!this.initPromise) {
      const worker = this.ensureWorker();
      this.initPromise = new Promise<void>((resolve) => {
        this.readyResolver = resolve;
        const request: WorkerRequest = { type: 'init' };
        worker.postMessage(request);
      });
    }
    return this.initPromise;
  }

  private send<T>(
    makeMessage: (requestId: number) => WorkerRequest,
    kind: 'build' | 'plan' | 'export',
  ): Promise<T> {
    const worker = this.ensureWorker();
    const requestId = ++this.sequence;
    return new Promise<T>((resolve, reject) => {
      if (kind === 'build') this.buildResolver = resolve as never as (payload: BuildPayload) => void;
      if (kind === 'plan') this.planResolver = resolve as never as (payload: PlanPayload) => void;
      this.pending.set(
        requestId,
        kind === 'export'
          ? { kind, resolve: resolve as never, reject }
          : { kind, reject },
      );
      worker.postMessage(makeMessage(requestId));
    });
  }

  /** Compute the 2D plan; only the latest document revision is kept in the queue. */
  requestPlan(doc: ProjectDoc, revision: number): void {
    this.planJob = { doc, revision };
    void this.pumpPlan();
  }

  private async pumpPlan(): Promise<void> {
    if (this.planBusy) return;
    this.planBusy = true;
    try {
      while (this.planJob) {
        const job = this.planJob;
        this.planJob = null;
        try {
          const payload = await this.send<PlanPayload>(
            (requestId) => ({ type: 'plan', requestId, doc: stripReference(job.doc), revision: job.revision }),
            'plan',
          );
          const current = usePlanStore.getState().plan;
          if (!current || payload.revision > current.revision) {
            usePlanStore.getState().setPlan(payload);
          }
        } catch {
          // a newer revision probably superseded this one
        }
      }
    } finally {
      this.planBusy = false;
    }
  }

  /** Build the 3D model; only the latest document revision is kept in the queue. */
  requestBuild(doc: ProjectDoc, revision: number): void {
    const state = useModelStore.getState();
    if (state.buildRevision === revision && state.buildKey === String(revision) && !state.building) {
      return;
    }
    this.buildJob = { doc, revision };
    void this.pumpBuild();
  }

  private async pumpBuild(): Promise<void> {
    if (this.buildBusy) return;
    this.buildBusy = true;
    try {
      while (this.buildJob) {
        const job = this.buildJob;
        this.buildJob = null;
        useModelStore.getState().startBuild(job.revision);
        try {
          const payload = await this.send<BuildPayload>(
            (requestId) => ({ type: 'build', requestId, doc: stripReference(job.doc), revision: job.revision }),
            'build',
          );
          useModelStore.getState().setResult({
            ...payload,
            key: String(job.revision),
            revision: job.revision,
          });
          for (const waiter of this.waiters.filter((item) => item.revision <= job.revision)) {
            waiter.resolve();
          }
          this.waiters = this.waiters.filter((item) => item.revision > job.revision);
        } catch (error) {
          const failure = error instanceof Error ? error : new Error(String(error));
          useModelStore.getState().setError(failure.message);
          useModelStore.getState().setBuilding(false);
          for (const waiter of this.waiters.splice(0)) waiter.reject(failure);
        }
      }
    } finally {
      this.buildBusy = false;
    }
  }

  /** Resolves when a build of at least the given revision has finished. */
  buildNow(doc: ProjectDoc, revision: number): Promise<void> {
    const model = useModelStore.getState();
    if (model.buildRevision === revision && !model.building && !model.error) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      this.waiters.push({ revision, resolve, reject });
      this.requestBuild(doc, revision);
    });
  }

  exportPart(
    part: 'base' | 'frame' | 'assembly' | 'cutAssembly' | 'piece' | 'plate',
    format: 'step' | 'stl',
    tolerance?: number,
    pieceId?: string,
    body?: 'base' | 'frame',
  ): Promise<ArrayBuffer> {
    return this.send<ArrayBuffer>(
      (requestId) => ({
        type: 'export',
        requestId,
        part,
        format,
        tolerance,
        pieceId,
        body,
      }),
      'export',
    );
  }

  terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    this.initPromise = null;
    this.pending.clear();
    this.planJob = null;
    this.buildJob = null;
  }
}

export const geometryClient = new GeometryClient();
