/* Calls into the solver worker, one promise per call, answered in order. */

import type { Methods } from './worker.js';

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const pending = new Map<number, (result: unknown) => void>();
let next = 0;

worker.onmessage = (event: MessageEvent<{ id: number; result: unknown }>) => {
    pending.get(event.data.id)!(event.data.result);
    pending.delete(event.data.id);
};

export const call = <M extends keyof Methods>(method: M, ...args: Parameters<Methods[M]>) =>
    new Promise<ReturnType<Methods[M]>>(resolve => {
        const id = next++;
        pending.set(id, resolve as (result: unknown) => void);
        worker.postMessage({ id, method, args });
    });
