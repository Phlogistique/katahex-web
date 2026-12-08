/*
 * The trainer's solver, off the main thread: some judgements search for a second or more.
 * Messages are calls on a CardEngine, opened per card and per set of known cards.
 */

import { cardById } from './cards.js';
import { CardEngine, type LemmaBook } from './engine.js';
import { BLUE, EMPTY, type Goal } from './solver.js';

const engines = new Map<string, CardEngine>();
/** The lemmas the player's lines proved during this session, by card. */
const books = new Map<string, LemmaBook>();
let opened: { cardId: string; known: string[] } | undefined;
let current: CardEngine | undefined;
/** While one link of a split is played: the empty cells outside it, which count as Blue's. */
let outside: number[] = [];
const masked = (state: Uint8Array) => state.map((c, i) => c === EMPTY && outside.includes(i) ? BLUE : c);

const engine = (cardId: string, known: string[], link?: Goal) => {
    const key = `${cardId}|${[...known].sort()}|${JSON.stringify(link)}`;
    if (!books.has(cardId)) books.set(cardId, { lemmas: [], patterns: [] });
    if (!engines.has(key)) engines.set(key, new CardEngine(cardById.get(cardId)!, known, link, books.get(cardId)));
    return engines.get(key)!;
};

const methods = {
    /** A new session: the lemmas of the last one are forgotten, and so are the engines that use them. */
    forget() {
        engines.clear();
        books.clear();
    },
    open(cardId: string, known: string[]) {
        opened = { cardId, known };
        current = engine(cardId, known);
        outside = [];
    },
    /** Judge one link of a split, or with `link` null, the whole card again. */
    focus(link: Goal | null, cells: number[]) {
        current = engine(opened!.cardId, opened!.known, link ?? undefined);
        outside = cells;
    },
    redWins: (state: Uint8Array, toMove: 1 | 2) => current!.redWins(masked(state), toMove),
    redAnswers: (state: Uint8Array) => current!.redAnswers(masked(state)),
    knownStatus: (state: Uint8Array) => current!.knownStatus(masked(state)),
    splitPlan: (state: Uint8Array) => current!.splitPlan(masked(state)),
    settledLink: (state: Uint8Array) => current!.settledLink(masked(state)),
    learn: (goal: Goal, state: Uint8Array, cells: number[]) => current!.learn(goal, masked(state), cells),
    lemmas: () => current!.book.lemmas,
    threatCover: (state: Uint8Array) => current!.threatCover(masked(state)),
    blueMoves: (state: Uint8Array, mustplay: number[]) => current!.blueMoves(masked(state), mustplay),
    intrusions: () => current!.intrusions(),
    holdsSome: (after: Uint8Array) => current!.holdsSome(masked(after)),
    inferior: (before: Uint8Array, move: number) => current!.inferior(masked(before), move),
    completed: (before: Uint8Array, move: number) => current!.completed(masked(before), move),
    betterAnswers: (before: Uint8Array, move: number) => current!.betterAnswers(masked(before), move),
};

export type Methods = typeof methods;

self.onmessage = (event: MessageEvent<{ id: number; method: keyof Methods; args: unknown[] }>) => {
    const { id, method, args } = event.data;
    const result = (methods[method] as (...a: unknown[]) => unknown)(...args);
    self.postMessage({ id, result });
};
