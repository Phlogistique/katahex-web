/*
 * The trainer's solver, off the main thread: some judgements search for a second or more.
 * Messages are calls that each name what they are about: nothing here depends on the calls before,
 * but for the lemmas the player's lines proved. The worker lives as long as a session, and so do they.
 */

import { cardById } from './cards.js';
import answerCosts from './data/answer-costs.json';
import { type Answers as StoredAnswers, CardEngine, drawingWins, drawnEscapeWins, type LemmaBook, type Sides } from './engine.js';
import type { Hex } from './geometry.js';
import { withRun } from './flanks.js';
import { BLUE, EMPTY, emptyCells, type Goal } from './solver.js';

/** What the player is judged on. */
export interface Subject {
    cardId: string;
    known: string[];
    /** For a ladder escape, which of its proof positions the defence starts from. */
    arrival: number;
    /** For a `run` card: the ladder drawn for this exercise. */
    run?: string;
    /** See `CardEngine.fluent`. */
    fluent: string[];
    /** While one link of a split is played: its goal, and the empty cells outside it, which count as Blue's. */
    link?: Goal;
    outside?: number[];
}

const ANSWERS = import.meta.glob<StoredAnswers>('./data/answers/*.json', { import: 'default' });
/** The stored answers of the cards asked about so far; undefined if a card has none, or they did not load: the solver then searches. */
const stored = new Map<string, StoredAnswers | undefined>();

const engines = new Map<string, CardEngine>();
/** The lemmas the player's lines proved, by card and run. */
const books = new Map<string, LemmaBook>();
const masked = ({ outside }: Subject, state: Uint8Array) => state.map((c, i) => c === EMPTY && outside?.includes(i) ? BLUE : c);

/**
 * By card, arrival and position (Red to move, dead cells filled, as the learnability measure keys
 * it): each candidate answer's cell, the highest level of the hard answers after it, and their
 * number, where the candidates do not all cost the same (learnability.md, "Answer hierarchy").
 */
const COSTS = answerCosts as Record<string, Record<string, Record<string, number[][]>>>;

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
    const { wins, unknown } = job.engine.redAnswers(job.state, [job.cells[job.done++]]);
    job.wins.push(...wins);
    job.unknown.push(...unknown);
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
const startAnswers = (about: Subject, state: Uint8Array): Answers => {
    const s = masked(about, state);
    const asked = engine(about);
    if (answers && answers.engine === asked && `${answers.state}` === `${s}`) return answers;
    // Someone still waiting for the previous position's answers gets them first.
    const previous = answers;
    while (previous?.waiting.length) judgeNext(previous);
    answers = { engine: asked, state: s, cells: emptyCells(s), done: 0, wins: [], unknown: [], waiting: [] };
    if (!answers.cells.length) return answers;
    self.postMessage({ progress: { done: 0, total: answers.cells.length } });
    tick.port2.postMessage(null);
    return answers;
};

const engine = ({ cardId, known, arrival, run, fluent, link }: Subject) => {
    const bookKey = `${cardId}|${run}`;
    const key = `${bookKey}|${[...known].sort()}|${arrival}|${JSON.stringify(link)}`;
    if (!books.has(bookKey)) books.set(bookKey, { lemmas: [], patterns: [] });
    if (!engines.has(key)) {
        const made = new CardEngine(run ? withRun(cardById.get(cardId)!, run) : cardById.get(cardId)!, known, { link, book: books.get(bookKey), arrival });
        made.useAnswers(stored.get(cardId)?.[run ?? arrival]);
        engines.set(key, made);
    }
    const result = engines.get(key)!;
    result.fluent = new Set(fluent);
    return result;
};
/** The whole card's engine, even while one link of a split is played. */
const wholeEngine = (about: Subject) => engine({ ...about, link: undefined });

const methods = {
    redWins: (about: Subject, state: Uint8Array, toMove: 1 | 2) => engine(about).redWins(masked(about, state), toMove),
    redWinsWithin: (about: Subject, state: Uint8Array, toMove: 1 | 2, ms: number) => engine(about).redWinsWithin(masked(about, state), toMove, ms),
    /** Finds Red's answers in the background, for `redAnswers` to return at once later. */
    warmUp(about: Subject, state: Uint8Array) {
        startAnswers(about, state);
    },
    redAnswers: (about: Subject, state: Uint8Array) => new Promise<{ wins: number[]; unknown: number[] }>(resolve => {
        const job = startAnswers(about, state);
        if (job.done === job.cells.length) resolve({ wins: job.wins, unknown: job.unknown });
        else job.waiting.push(resolve);
    }),
    knownStatus: (about: Subject, state: Uint8Array) => engine(about).knownStatus(masked(about, state)),
    settledLink: (about: Subject, state: Uint8Array) => engine(about).settledLink(masked(about, state)),
    learn: (about: Subject, goal: Goal, state: Uint8Array, cells: number[]) => engine(about).learn(goal, masked(about, state), cells),
    lemmas: (about: Subject) => engine(about).book.lemmas,
    threatCover: (about: Subject, state: Uint8Array) => engine(about).threatCover(masked(about, state)),
    blueMoves: (about: Subject, state: Uint8Array, mustplay: number[]) => engine(about).blueMoves(masked(about, state), mustplay),
    intrusions: (about: Subject) => wholeEngine(about).intrusions(),
    drawingWins: (cardId: string, stones: Hex[], carrier: Hex[], marks: Sides) => drawingWins(cardById.get(cardId)!, stones, carrier, marks),
    drawnEscapeWins: (cardId: string, carrier: Hex[], plus: Hex[]) => drawnEscapeWins(cardById.get(cardId)!, carrier, plus),
    holdsSome: (about: Subject, after: Uint8Array) => engine(about).holdsSome(masked(about, after)),
    blueCut: (about: Subject, after: Uint8Array) => engine(about).blueCut(masked(about, after)),
    inferior: (about: Subject, before: Uint8Array, move: number) => engine(about).inferior(masked(about, before), move),
    completed: (about: Subject, before: Uint8Array, move: number) => engine(about).completed(masked(about, before), move),
    practised: (about: Subject, before: Uint8Array, move: number) => engine(about).practised(masked(about, before), move),
    betterAnswers: (about: Subject, before: Uint8Array, move: number) => engine(about).betterAnswers(masked(about, before), move),
    /**
     * The answers that cost strictly less than Red's `move`, with both costs as [highest level,
     * hard answers], or null if none does or the measure did not reach this position.
     */
    cheaper(about: Subject, before: Uint8Array, move: number): { cells: number[]; best: number[]; yours: number[] } | null {
        const byKey = COSTS[about.cardId]?.[about.arrival];
        if (!byKey) return null;
        const whole = wholeEngine(about);
        const s = before.slice();
        whole.full.fillDead(s);
        // The measure keeps one position per set its symmetries swap.
        for (const map of whole.symmetries(whole.setup.start)) {
            const image = new Uint8Array(s.length);
            s.forEach((c, i) => { image[map[i]] = c; });
            const costs = byKey[image.join('')];
            if (!costs) continue;
            const yours = costs.find(([cell]) => cell === map[move]);
            const order = (a: number[], b: number[]) => a[1] - b[1] || a[2] - b[2];
            const best = costs.reduce((a, b) => order(a, b) <= 0 ? a : b);
            if (!yours || order(yours, best) <= 0) return null;
            const cells = costs.filter(c => order(c, best) === 0).map(([cell]) => map.indexOf(cell));
            return { cells, best: best.slice(1), yours: yours.slice(1) };
        }
        return null;
    },
};

export type Methods = typeof methods;

// Thrown outside the promise, a failure reaches the page as the worker's error event.
self.onunhandledrejection = event => reportError(event.reason);

self.onmessage = async (event: MessageEvent<{ id: number; method: keyof Methods; args: unknown[] }>) => {
    const { id, method, args } = event.data;
    const about = args[0] as Subject | string;
    const cardId = typeof about === 'string' ? about : about.cardId;
    if (!stored.has(cardId)) stored.set(cardId, await ANSWERS[`./data/answers/${cardId}.json`]?.().catch(() => undefined));
    const result = await (methods[method] as (...a: unknown[]) => unknown)(...args);
    self.postMessage({ id, result });
};
