/*
 * The trainer's solver, off the main thread: some judgements search for a second or more.
 * Messages are calls on a CardEngine, opened per card and per set of known cards.
 */

import { cardById } from './cards.js';
import { CardEngine, drawingWins, type LemmaBook, type Sides } from './engine.js';
import type { Hex } from './geometry.js';
import { BLUE, EMPTY, type Goal, RED } from './solver.js';

const engines = new Map<string, CardEngine>();
/** The lemmas the player's lines proved during this session, by card. */
const books = new Map<string, LemmaBook>();
let opened: { cardId: string; known: string[]; arrival: number; fluent: string[] } | undefined;
let current: CardEngine | undefined;
/** While one link of a split is played: the empty cells outside it, which count as Blue's. */
let outside: number[] = [];
const masked = (state: Uint8Array) => state.map((c, i) => c === EMPTY && outside.includes(i) ? BLUE : c);

/**
 * Red's answers in one position, judged one empty cell per task: a call that comes in meanwhile,
 * such as the player's answer, waits for one cell instead of all of them.
 */
interface Answers {
    engine: CardEngine;
    state: Uint8Array;
    cells: number[];
    done: number;
    wins: number[];
    unknown: number[];
    waiting: ((answers: { wins: number[]; unknown: number[] }) => void)[];
}
let answers: Answers | undefined;

const judgeNext = (job: Answers) => {
    const cell = job.cells[job.done++];
    const s = job.state.slice();
    s[cell] = RED;
    const result = job.engine.redWins(s, BLUE);
    if (result === true) job.wins.push(cell);
    if (result === undefined) job.unknown.push(cell);
    if (job.done === job.cells.length) {
        job.waiting.forEach(resolve => resolve({ wins: job.wins, unknown: job.unknown }));
        job.waiting = [];
    }
    self.postMessage({ progress: job.done < job.cells.length ? { done: job.done, total: job.cells.length } : null });
};

const tick = new MessageChannel();
tick.port1.onmessage = () => {
    if (!answers || answers.done === answers.cells.length) return;
    judgeNext(answers);
    tick.port2.postMessage(null);
};

/** Starts finding Red's answers in this position, unless that is already under way or done. */
const startAnswers = (state: Uint8Array): Answers => {
    const s = masked(state);
    if (answers && answers.engine === current && `${answers.state}` === `${s}`) return answers;
    // Someone still waiting for the previous position's answers gets them first.
    const previous = answers;
    while (previous?.waiting.length) judgeNext(previous);
    answers = { engine: current!, state: s, cells: [...s.keys()].filter(i => s[i] === EMPTY), done: 0, wins: [], unknown: [], waiting: [] };
    if (!answers.cells.length) return answers;
    self.postMessage({ progress: { done: 0, total: answers.cells.length } });
    tick.port2.postMessage(null);
    return answers;
};

const engine = (cardId: string, known: string[], arrival: number, fluent: string[], link?: Goal) => {
    const key = `${cardId}|${[...known].sort()}|${arrival}|${JSON.stringify(link)}`;
    if (!books.has(cardId)) books.set(cardId, { lemmas: [], patterns: [] });
    if (!engines.has(key)) engines.set(key, new CardEngine(cardById.get(cardId)!, known, link, books.get(cardId), arrival));
    const result = engines.get(key)!;
    result.fluent = new Set(fluent);
    return result;
};

const methods = {
    /** A new session: the lemmas of the last one are forgotten, and so are the engines that use them. */
    forget() {
        engines.clear();
        books.clear();
    },
    /**
     * `arrival`: for a ladder escape, which of its proof positions the defence starts from.
     * `fluent`: see `CardEngine.fluent`.
     */
    open(cardId: string, known: string[], arrival: number, fluent: string[]) {
        opened = { cardId, known, arrival, fluent };
        current = engine(cardId, known, arrival, fluent);
        outside = [];
    },
    /** The player's fluent patterns changed: the first intrusions of the card opened, under them. */
    setFluent(fluent: string[]) {
        opened!.fluent = fluent;
        for (const e of engines.values()) e.fluent = new Set(fluent);
        return engine(opened!.cardId, opened!.known, opened!.arrival, fluent).intrusions();
    },
    /** Judge one link of a split, or with `link` null, the whole card again. */
    focus(link: Goal | null, cells: number[]) {
        current = engine(opened!.cardId, opened!.known, opened!.arrival, opened!.fluent, link ?? undefined);
        outside = cells;
    },
    redWins: (state: Uint8Array, toMove: 1 | 2) => current!.redWins(masked(state), toMove),
    /** Finds Red's answers in the background, for `redAnswers` to return at once later. */
    warmUp(state: Uint8Array) {
        startAnswers(state);
    },
    redAnswers: (state: Uint8Array) => new Promise<{ wins: number[]; unknown: number[] }>(resolve => {
        const job = startAnswers(state);
        if (job.done === job.cells.length) resolve({ wins: job.wins, unknown: job.unknown });
        else job.waiting.push(resolve);
    }),
    knownStatus: (state: Uint8Array) => current!.knownStatus(masked(state)),
    splitPlan: (state: Uint8Array) => current!.splitPlan(masked(state)),
    settledLink: (state: Uint8Array) => current!.settledLink(masked(state)),
    learn: (goal: Goal, state: Uint8Array, cells: number[]) => current!.learn(goal, masked(state), cells),
    lemmas: () => current!.book.lemmas,
    threatCover: (state: Uint8Array) => current!.threatCover(masked(state)),
    blueMoves: (state: Uint8Array, mustplay: number[]) => current!.blueMoves(masked(state), mustplay),
    intrusions: () => current!.intrusions(),
    drawingWins: (cardId: string, stones: Hex[], carrier: Hex[], marks: Sides) => drawingWins(cardById.get(cardId)!, stones, carrier, marks),
    holdsSome: (after: Uint8Array) => current!.holdsSome(masked(after)),
    inferior: (before: Uint8Array, move: number) => current!.inferior(masked(before), move),
    completed: (before: Uint8Array, move: number) => current!.completed(masked(before), move),
    practised: (before: Uint8Array, move: number) => current!.practised(masked(before), move),
    betterAnswers: (before: Uint8Array, move: number) => current!.betterAnswers(masked(before), move),
};

export type Methods = typeof methods;

self.onmessage = async (event: MessageEvent<{ id: number; method: keyof Methods; args: unknown[] }>) => {
    const { id, method, args } = event.data;
    const result = await (methods[method] as (...a: unknown[]) => unknown)(...args);
    self.postMessage({ id, result });
};
