/* Calls into the solver worker, one promise per call. The worker lives as long as a session. */

import { ref } from 'vue';
import type { Methods } from './worker.js';

const pending = new Map<number, { resolve: (result: any) => void; reject: (error: Error) => void }>();
let next = 0;

/** What the solver is doing: calls not yet answered, how far Red's answers in the background have got, and its last failure. */
export const solverWork = ref<{ calls: number; answers: { done: number; total: number } | null; failure: string | null }>({ calls: 0, answers: null, failure: null });

const startWorker = () => {
    const started = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    started.onmessage = (event: MessageEvent<{ id: number; result: unknown } | { progress: { done: number; total: number } | null }>) => {
        if ('progress' in event.data) {
            solverWork.value.answers = event.data.progress;
            return;
        }
        pending.get(event.data.id)!.resolve(event.data.result);
        pending.delete(event.data.id);
        solverWork.value.calls = pending.size;
    };
    // The worker threw, or did not load: the calls it had fail, and the next call starts another.
    started.onerror = event => {
        started.terminate();
        worker = undefined;
        const failure = event.message || 'it did not load';
        solverWork.value = { calls: 0, answers: null, failure };
        for (const { reject } of pending.values()) reject(new Error(failure));
        pending.clear();
    };
    return started;
};
let worker: Worker | undefined = startWorker();

/** The session is over: its worker stops, its calls never settle, and a new worker gets ready for the next one. */
export const endSession = () => {
    worker?.terminate();
    pending.clear();
    solverWork.value.calls = 0;
    solverWork.value.answers = null;
    worker = startWorker();
};

export const call = <M extends keyof Methods>(method: M, ...args: Parameters<Methods[M]>) =>
    new Promise<Awaited<ReturnType<Methods[M]>>>((resolve, reject) => {
        const id = next++;
        pending.set(id, { resolve, reject });
        solverWork.value.calls = pending.size;
        worker ??= startWorker();
        worker.postMessage({ id, method, args });
    });
