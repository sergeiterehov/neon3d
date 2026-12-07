import type { WorkerRequest, WorkerResponse, BuildRequest, BuildPayload } from './types';

type Pending =
  | { kind: 'build'; resolve: (payload: BuildPayload) => void; reject: (error: Error) => void }
  | { kind: 'export'; resolve: (buffer: ArrayBuffer) => void; reject: (error: Error) => void };

class GeometryClient {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private readyResolver: (() => void) | null = null;
  private pending = new Map<number, Pending>();
  private sequence = 0;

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
      if (
        message.type === 'build-result' ||
        message.type === 'build-error' ||
        message.type === 'export-result' ||
        message.type === 'export-error'
      ) {
        const pending = this.pending.get(message.requestId);
        if (!pending) return;
        this.pending.delete(message.requestId);
        if (message.type === 'build-result' && pending.kind === 'build') {
          pending.resolve(message.payload);
        } else if (message.type === 'build-error') {
          pending.reject(new Error(message.message));
        } else if (message.type === 'export-result' && pending.kind === 'export') {
          pending.resolve(message.buffer);
        } else if (message.type === 'export-error') {
          pending.reject(new Error(message.message));
        }
      }
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || 'Geometry worker crashed');
      for (const pending of this.pending.values()) pending.reject(error);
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
    kind: 'build' | 'export',
  ): Promise<T> {
    const worker = this.ensureWorker();
    const requestId = ++this.sequence;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(requestId, { kind, resolve: resolve as never, reject });
      worker.postMessage(makeMessage(requestId));
    });
  }

  build(request: BuildRequest): Promise<BuildPayload> {
    return this.send<BuildPayload>(
      (requestId) => ({ type: 'build', requestId, request }),
      'build',
    );
  }

  exportPart(
    part: 'base' | 'frame' | 'assembly' | 'cutAssembly' | 'piece' | 'plate',
    format: 'step' | 'stl',
    tolerance?: number,
    pieceId?: string,
    body?: 'base' | 'frame',
    includePlates?: boolean,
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
        includePlates,
      }),
      'export',
    );
  }

  terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    this.initPromise = null;
    this.pending.clear();
  }
}

export const geometryClient = new GeometryClient();
