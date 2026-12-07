/*
 * The trainer's solver, off the main thread: some judgements search for a second or more.
 * Messages are calls on a CardEngine, opened per card and per set of known cards.
 */

import { cardById } from './cards.js';
import { CardEngine } from './engine.js';

const engines = new Map<string, CardEngine>();
let current: CardEngine | undefined;

const methods = {
    open(cardId: string, known: string[]) {
        const key = `${cardId}|${[...known].sort()}`;
        current = engines.get(key) ?? new CardEngine(cardById.get(cardId)!, known);
        engines.set(key, current);
    },
    redWins: (state: Uint8Array, toMove: 1 | 2) => current!.redWins(state, toMove),
    redAnswers: (state: Uint8Array) => current!.redAnswers(state),
    knownStatus: (state: Uint8Array) => current!.knownStatus(state),
    blueMoves: (state: Uint8Array, mustplay: number[]) => current!.blueMoves(state, mustplay),
    intrusions: () => current!.intrusions(),
    holdsSome: (after: Uint8Array) => current!.holdsSome(after),
    inferior: (before: Uint8Array, move: number) => current!.inferior(before, move),
    completed: (before: Uint8Array, move: number) => current!.completed(before, move),
    betterAnswers: (before: Uint8Array, move: number) => current!.betterAnswers(before, move),
};

export type Methods = typeof methods;

self.onmessage = (event: MessageEvent<{ id: number; method: keyof Methods; args: unknown[] }>) => {
    const { id, method, args } = event.data;
    const result = (methods[method] as (...a: unknown[]) => unknown)(...args);
    self.postMessage({ id, result });
};
