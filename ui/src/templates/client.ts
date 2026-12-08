/* Calls into the solver worker, one promise per call. */

import { ref } from 'vue';
import type { Methods } from './worker.js';

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const pending = new Map<number, (result: unknown) => void>();
let next = 0;

/** What the solver is doing: calls not yet answered, and how far Red's answers in the background have got. */
export const solverWork = ref<{ calls: number; answers: { done: number; total: number } | null }>({ calls: 0, answers: null });

worker.onmessage = (event: MessageEvent<{ id: number; result: unknown } | { progress: { done: number; total: number } | null }>) => {
    if ('progress' in event.data) {
        solverWork.value.answers = event.data.progress;
        return;
    }
    pending.get(event.data.id)!(event.data.result);
    pending.delete(event.data.id);
    solverWork.value.calls = pending.size;
};

export const call = <M extends keyof Methods>(method: M, ...args: Parameters<Methods[M]>) =>
    new Promise<Awaited<ReturnType<Methods[M]>>>(resolve => {
        const id = next++;
        pending.set(id, resolve as (result: unknown) => void);
        solverWork.value.calls = pending.size;
        worker.postMessage({ id, method, args });
    });
