// The job queue (design §4.4): priorities, a concurrency limit, one job per key, and cancellation through AbortSignal.
// An aborted job keeps its slot until its promise settles: Transformers.js only stops between tokens (the spike measured
// 0.4–3.6 s), so the device is still busy and starting the next job early would only make both slower.

/** Lower runs first: a click (manual), then the selected item, then items scrolled into view. */
export const ALT_PRIORITY = { manual: 0, select: 1, visible: 2 } as const;
export type AltPriority = keyof typeof ALT_PRIORITY;

export interface AltJob<T> {
  readonly key: string;
  readonly promise: Promise<T>;
  /** Abort it: a queued job leaves at once; a running one is told to stop and its slot frees when it settles. */
  cancel(): void;
}

export interface AltQueue {
  /** Queue `run` under `key`, or join the job already queued or running for that key (raising its priority if needed). */
  add<T>(key: string, priority: AltPriority, run: (signal: AbortSignal) => Promise<T>): AltJob<T>;
  cancel(key: string): void;
  cancelAll(): void;
  /** Queued and running jobs, settling ones included. */
  readonly size: number;
  readonly running: number;
}

interface Entry { key: string; rank: number; seq: number; run: (s: AbortSignal) => Promise<unknown>; ctl: AbortController; resolve(v: unknown): void; reject(e: unknown): void; promise: Promise<unknown>; started: boolean; lifo: boolean }

const abortError = () => new DOMException('The alt text job was cancelled.', 'AbortError');

export function createAltQueue({ concurrency = 1 }: { concurrency?: number } = {}): AltQueue {
  const byKey = new Map<string, Entry>();
  const waiting: Entry[] = [];
  let running = 0;
  let seq = 0;

  const next = (): Entry | undefined => {
    if (!waiting.length) return undefined;
    // lowest rank first; within a rank, first in first out, except 'visible', newest first (what is on screen now)
    let best = 0;
    for (let i = 1; i < waiting.length; i++) {
      const a = waiting[i]!, b = waiting[best]!;
      if (a.rank < b.rank || (a.rank === b.rank && (a.lifo ? a.seq > b.seq : a.seq < b.seq))) best = i;
    }
    return waiting.splice(best, 1)[0];
  };

  const pump = () => {
    while (running < concurrency) {
      const e = next();
      if (!e) return;
      e.started = true; running++;
      let p: Promise<unknown>;
      try { p = Promise.resolve(e.run(e.ctl.signal)); } catch (err) { p = Promise.reject(err); }
      p.then((v) => (e.ctl.signal.aborted ? e.reject(abortError()) : e.resolve(v)), (err) => e.reject(e.ctl.signal.aborted ? abortError() : err))
        .finally(() => { running--; if (byKey.get(e.key) === e) byKey.delete(e.key); pump(); });
    }
  };

  const drop = (e: Entry) => {
    e.ctl.abort();
    if (!e.started) {
      const i = waiting.indexOf(e);
      if (i >= 0) waiting.splice(i, 1);
      byKey.delete(e.key);
      e.reject(abortError());
    } else if (byKey.get(e.key) === e) byKey.delete(e.key); // a new add() for this key queues a fresh job; this one settles on its own
  };

  return {
    add<T>(key: string, priority: AltPriority, run: (signal: AbortSignal) => Promise<T>): AltJob<T> {
      const rank = ALT_PRIORITY[priority];
      let e = byKey.get(key);
      if (e && !e.ctl.signal.aborted) {
        if (!e.started && rank < e.rank) { e.rank = rank; e.lifo = priority === 'visible'; }
      } else {
        let resolve!: (v: unknown) => void, reject!: (e: unknown) => void;
        const promise = new Promise<unknown>((res, rej) => { resolve = res; reject = rej; });
        promise.catch(() => {}); // a caller that only cancels must not see an unhandled rejection
        e = { key, rank, seq: seq++, run: run as Entry['run'], ctl: new AbortController(), resolve, reject, promise, started: false, lifo: priority === 'visible' };
        byKey.set(key, e);
        waiting.push(e);
        pump();
      }
      const entry = e;
      return { key, promise: entry.promise as Promise<T>, cancel: () => drop(entry) };
    },
    cancel(key) { const e = byKey.get(key); if (e) drop(e); },
    cancelAll() { for (const e of [...byKey.values()]) drop(e); },
    get size() { return waiting.length + running; },
    get running() { return running; }
  };
}
