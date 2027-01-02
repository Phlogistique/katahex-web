/*
 * The trainer's judgements about one card: whether a move keeps Red connected, whether Red is
 * now connected by templates the player knows, and where Blue intrudes next. Runs in a worker.
 */

import { type Card, CARDS, cardById, problemById, PROVEN_OFFLINE } from './cards.js';
import creations from './data/creations.json';
import { ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey, mirror, placements } from './geometry.js';
import { BLUE, type Chain, clear, type Colour, EDGE, EMPTY, emptyCells, type Goal, middleStones, type Pattern, type Proof, RED, redGroups, Region, Solver, withStone } from './solver.js';
import { escapeIn, escapeOf } from './ladders.js';
import { goalOf, hexOf, patternOf, type Position, positionFromHexboard, positionOf, problemOf, regionOf } from './template.js';

/** Positions a judgement may search before the trainer says it cannot tell. */
export const BUDGET = 20000;

/** Milliseconds to look for Blue's cut, while the player waits. */
const CUT_TIME = 2000;

export interface Setup {
    position: Position;
    region: Region;
    start: Uint8Array;
    goal: Goal;
    /** In a switchback's defence, the cells above the ladder's stones, where the ladder back runs. */
    room?: Hex[];
}

/** `claim`: which of the card's claims, when it has several. */
export const setupOf = (card: Card, claim = 0): Setup => {
    const position = positionOf(card, claim);
    // A sequence plays out on the whole diagram, its numbered stones not yet placed.
    if (card.kind === 'sequence') {
        const numbered = new Set([...position.labels].filter(([, label]) => /^\d+$/.test(label)).map(([k]) => k));
        position.red = position.red.filter(h => !numbered.has(hexKey(h)));
        position.blue = position.blue.filter(h => !numbered.has(hexKey(h)));
    }
    const region = regionOf(position);
    const start = new Uint8Array(region.size);
    for (const h of position.red) start[region.at(h)!] = RED;
    for (const h of position.blue) start[region.at(h)!] = BLUE;
    return { position, region, start, goal: goalOf(position, region) };
};

/**
 * The position a defence starts from: one of the card's proof positions (`arrival`, an index into
 * its arrivals). For a template, that picks its claim. For a ladder escape, it is where the ladder
 * arrives, with the ladder's earlier stones. In the proof a cell of the region that the arrival
 * does not use is Blue's, even on the ladder's row: here Red owns it, as in a game. Above the
 * ladder, the board leaves it out, or shows it as empty if it is room for a ladder back.
 */
export const defenceSetupOf = (card: Card, arrival = 0): Setup => {
    const escape = card.kind === 'escape' ? escapeOf(card) : null;
    if (!escape) return setupOf(card, arrival);
    const diagram = positionOf(card);
    const { region } = escape;
    const { goal, ladder, ...from } = escape.arrivals[arrival];
    const start = from.start.slice();
    for (const i of ladder.red.map(h => region.at(h)).filter(i => i !== undefined)) if (start[i] === BLUE) start[i] = RED;
    const outside = (h: Hex) => region.at(h) === undefined;
    const stone = region.hexes[goal[0][0]];
    const room = goal.length > 1 ? [stone, ...ladder.red].flatMap(h => [1, 2].map(up => ({ c: h.c - up, r: h.r + up }))) : undefined;
    const ladderKeys = new Set([...diagram.hexes, ...ladder.blue].map(hexKey));
    const used = region.hexes.filter((h, i) => start[i] !== BLUE || ladderKeys.has(hexKey(h)));
    const hexes = new Map([...diagram.hexes, ...used, ...ladder.red, ...ladder.blue, ...room ?? []].map(h => [hexKey(h), h]));
    const position: Position = {
        ...diagram,
        hexes: [...hexes.values()],
        red: [...diagram.red, ...ladder.red.filter(outside)],
        blue: [...diagram.blue, ...ladder.blue.filter(outside)],
        labels: new Map([...[...diagram.labels].filter(([, label]) => label !== '→'), [hexKey(stone), '↑']]),
        gates: new Set([...diagram.gates].filter(k => diagram.labels.get(k) !== '→')),
        terminals: [stone],
        up: [stone],
        down: [],
    };
    return { position, region, start, goal, room };
};

/** Whether a cell is room for a switchback's ladder back that the solver gives to Blue. Boards show it as empty. */
export const isRoomIn = ({ room, region, start }: Setup, h: Hex): boolean => {
    const i = region.at(h);
    return !!room?.some(cell => hexKey(cell) === hexKey(h)) && (i === undefined || start[i] === BLUE);
};

/** For a template with helper stones: the goal that connects every stone. */
export const everyStoneOf = (card: Card, { position, region, goal }: Setup): Goal | undefined => {
    if (card.kind !== 'template' || goal.length !== 1 || position.red.length <= position.terminals.length) return undefined;
    const stones = position.red.map(h => region.at(h)!);
    return [position.edge ? [...stones, EDGE] : stones];
};

/** A hash of all that decides who wins a position: the cells, their links, the stones and the goals. */
export const fingerprintOf = ({ region, start, goal }: Setup, everyStone?: Goal): string => {
    const text = JSON.stringify([region.graph, [...start], goal, everyStone]);
    return ([...text].reduce((hash, c) => Math.imul(hash ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0).toString(16);
};

/** Every template, pivot and ladder escape card, as patterns for the chain finder. */
const patternsOf = (cards: Card[]): Pattern[] => cards.map(lemmaOf).filter(p => p !== null);
let full: Pattern[] | undefined;
/** What the full solver knows: templates proven only offline have no card, but are lemmas too. */
export const allPatterns = () => full ??= patternsOf([...CARDS, ...[...PROVEN_OFFLINE].map(id => problemById.get(id)!)]);

let ladders: Map<string, string> | undefined;
/** A ladder into an escape is also Selinger's ladder L_k of the escape's row, the catalogue's `ladder-row-k`. */
export const ladderOf = (id: string) => (ladders ??= new Map(allPatterns().flatMap(p => p.kind === 'escape' ? [[p.id, `ladder-row-${p.ladder.row}`]] : []))).get(id);

/** One ladder of a ladder creation template's claims, on one row. */
export interface CreationSide { claim: number; ladder: number; row: number }

/**
 * A card as a pattern for the chain finder, from its first claim, if it is a pivot, a ladder
 * escape or a template that connects its stones, not stones joined outside it. A ladder creation
 * template is one through its `sides`, those proven pass-robust (data/creations.json).
 */
export const lemmaOf = (card: Card): Pattern | null => lemmaWith(card, (creations as Record<string, CreationSide[]>)[card.id] ?? []);
export const lemmaWith = (card: Card, sides: CreationSide[]): Pattern | null => {
    const escape = escapeOf(card);
    if (escape) return escape.pivot ?? escape.pattern;
    if (card.kind === 'run') return { id: card.id, kind: 'run', red: [], carrier: [], edge: false };
    const position = positionOf(card);
    if (card.kind === 'pivot') return patternOf(card.id, position);
    if (card.kind !== 'template' || position.joined.some(group => group.length > 1)) return null;
    if (!position.ladders.length) return patternOf(card.id, position);
    if (!sides.length) return null;
    const { id, red, helpers, carrier, edge } = patternOf(card.id, position);
    const ladders = sides.map(({ claim, ladder, row }) => {
        const { arrow, cells } = positionOf(card, claim).ladders[ladder];
        const turn = arrow === '→' ? (h: Hex) => h : mirror;
        return { row, stone: cells.find(h => h.r === row)!, step: turn({ c: -1, r: 0 }), down: turn({ c: 1, r: -1 }) };
    });
    return { id, red, helpers, carrier, edge, kind: 'creation', ladders };
};

/** A cell next to no other, where Blue passes: see `robustSetupOf`. */
const PASS: Hex = { c: 1000, r: 1000 };

/**
 * The position that checks one ladder of a ladder creation template pass-robust on one row: the
 * claim with that ladder alone, on that row alone, and a cell PASS that every ladder alternative
 * needs clear. Blue playing PASS stands for Blue playing outside the template, after which Red
 * must connect. If Red wins, the template followed by any number of empty columns and an escape
 * of that row connects (see `Solver.escapeLinks`); one PASS is enough, since Blue's later moves
 * outside are passes, which never help Blue to cut.
 */
export const robustSetupOf = (card: Card, { claim, ladder, row }: CreationSide): Setup => {
    const { position, start } = setupOf(card, claim);
    const region = new Region([...position.region, PASS], true, position.joined);
    const [connect, ...ladders] = goalOf({ ...position, ladders: [position.ladders[ladder]] }, region, row);
    return { position, region, start: Uint8Array.of(...start, EMPTY), goal: [connect, ...ladders.map(a => [...a, clear(region.size - 1)])] };
};

/**
 * The positions a template's stored proofs are about: one for a template or a pivot,
 * several for a ladder escape (see ladders.ts). `cells`: those the minimality proofs test.
 */
export const proofSetupOf = (card: Card): { region: Region; arrivals: { start: Uint8Array; goal: Goal }[]; cells: number[]; paths?: Map<number, number[]> } => {
    const escape = escapeOf(card);
    if (escape) return { region: escape.region, arrivals: escape.arrivals, cells: escape.own, paths: escape.paths };
    const { region, start } = setupOf(card);
    return { region, arrivals: card.claims.map((_, claim) => ({ start, goal: setupOf(card, claim).goal })), cells: [...start.keys()] };
};

/**
 * A minimality proof's position: `start` without cell i. An empty cell becomes Blue's; a red stone
 * is removed, and so is the path that grounds it if it is marked ↓.
 */
export const withoutCell = (start: Uint8Array, i: number, paths?: Map<number, number[]>): Uint8Array => {
    const without = start.slice();
    without[i] = start[i] === EMPTY ? BLUE : EMPTY;
    for (const j of paths?.get(i) ?? []) without[j] = BLUE;
    return without;
};

/** A template's stored proofs: see scripts/prove-catalogue.ts. */
export interface TemplateProofs {
    /** The templates the proofs rely on. */
    library: string[];
    /** Validity, in the first position of `proofSetupOf`; `others`, in the others. */
    valid: Proof;
    others?: Proof[];
    /** For a cell whose minimality proof is in another position than the first: which. */
    minimalIn?: Record<number, number>;
    /** By cell: Blue's proof that the template fails without it. */
    minimal: Record<number, Proof>;
    /** Cells the template does not need. */
    spare: number[];
    /** Cells the solver could not settle within its budget. */
    undecided: number[];
    /** For a ladder creation template: its pass-robust ladders (`robustSetupOf`), with Red's proofs. */
    robust?: (CreationSide & { proof: Proof })[];
}

export interface Known {
    /** How Red is connected, by stones or by known templates; null if Red is not yet. */
    chain: Chain | null;
    /**
     * With Blue to move: where Blue must play to stop Red's known one-move connections, or, if
     * Blue cannot stop them all, where Blue can stop some.
     */
    mustplay: number[];
    /**
     * Cells that each connect Red at once by adding only fluent links, with no cell that Blue could
     * play to stop them all.
     */
    fork: { move: number; chain: Chain }[] | null;
    /**
     * Two links through a red group, each settled as above, in areas with no cell in common: Blue
     * attacks one at a time, and Red answers in the same one.
     */
    split: [Known, Known] | null;
}

/** A connection the player's lines proved: Red joins its ends with these stones and empty cells, Blue owning every other cell. */
export interface Lemma {
    /** Numbered in the order they were found, from 1. */
    number: number;
    /** A stone of each red group it joins, or EDGE. */
    ends: number[];
    /**
     * If Red wins one of several goals, such as a switchback's, but cannot choose which: those goals,
     * `ends` being all they join. The lemma then holds on these cells only.
     */
    goal?: Goal;
    stones: number[];
    carrier: number[];
}
type Shape = Omit<Lemma, 'number'>;

/** The lemmas of one card, shared by its engines: as the player sees them, and those without a `goal` as patterns for the chain finder. */
export interface LemmaBook {
    lemmas: Lemma[];
    patterns: Pattern[];
}

/** How Blue cuts Red off (see `blueCut`). */
export interface Cut { moves: number[]; pairs: number[][] }

/**
 * A card's stored answers, by arrival (see `defenceSetupOf`) and position, a digit per cell. `wins`:
 * Red's winning answers, then for a template with helper stones, those that keep every stone
 * connected. `cuts`: Blue's cuts, each `after` the losing answers it refutes; an answer without one
 * is one whose cut was not found. `setup` is the `fingerprint` of the engine they are for.
 */
export type Answers = Record<string, { setup: string; positions: Record<string, { wins: number[][]; cuts?: (Cut & { after: number[] })[] }> }>;

/** The most cuts one `learn` tries, so that the solver's checks stay quick. */
const MAX_SPLITS = 8;
/** Milliseconds to turn a position the player's lines proved into lemmas, and to do so for all those a line closes. */
const LEARN_MS = 1000;
export const LEARN_ALL_MS = 2000;

/**
 * Whether `step` is what is left of `lemma` once Blue plays in its carrier and Red answers: the
 * same ends, every stone of `lemma`, and no cell outside it. A player who knows `lemma` knows it.
 */
const isStep = (step: Shape, lemma: Shape): boolean => {
    const cells = new Set([...lemma.stones, ...lemma.carrier]);
    return !step.goal === !lemma.goal && step.ends.length === lemma.ends.length && step.ends.every(t => lemma.ends.includes(t))
        && lemma.stones.every(i => step.stones.includes(i)) && step.carrier.every(i => cells.has(i));
};

/** Whether Red wins, or undefined if the solver has not found out at the time `end`. */
const winsBefore = (solver: Solver, state: Uint8Array, toMove: Colour, end: number): boolean | undefined => {
    let wins: boolean | undefined;
    while (wins === undefined && performance.now() < end) wins = solver.tryRedWins(state, toMove, 10);
    return wins;
};

/** A settled part of a position: see `settledParts`. */
export interface Part { pattern: string; carrier: number[]; groups: number[] }
/** Positions the solver may search for each part. */
const PART_BUDGET = 50;

/** Enough of these threats, smallest first, that the cells they all need are those every one needs. */
const cover = <T extends { area: number[] }>(threats: T[]): T[] => {
    const sorted = [...threats].sort((a, b) => a.area.length - b.area.length);
    if (!sorted.length) return [];
    const chosen = [sorted[0]];
    let left = sorted[0].area;
    for (let next; (next = sorted.find(t => left.some(c => !t.area.includes(c))));) {
        chosen.push(next);
        left = left.filter(c => next.area.includes(c));
    }
    return chosen;
};

/** Whether what the player knows connects Red: by a chain, a fork or a split. */
export const settles = (known: Known) => !!(known.chain || known.fork || known.split);

const areaOf = (known: Known): number[] => known.chain?.carrier
    ?? known.fork?.flatMap(t => [t.move, ...t.chain.carrier])
    ?? known.split!.flatMap(areaOf);

export class CardEngine {
    readonly setup: Setup;
    readonly full: Solver;
    private known: Solver;
    /**
     * The patterns the player connects with at a glance, `direct` for a stone touching what it
     * joins: Blue does not play where Red has a move that adds only links of these.
     */
    fluent = new Set<string>();
    private knownPatterns: Pattern[];
    /** Whether the player has learned that their own stones can play the edge. */
    private inland: boolean;
    /** Solvers for the links of a split, by goal and by what they know. */
    private links = new Map<string, Solver>();
    /** For a template with helper stones: the solver whose goal connects every stone. */
    readonly allStones?: Solver;
    /** For an edge template with several stones to connect: any one of them reaching the edge. */
    private anyStone?: Solver;

    /** The stored cuts, by position. */
    private readonly storedCuts = new Map<string, Cut>();

    readonly book: LemmaBook;

    /** `arrival`: see `defenceSetupOf`. */
    constructor(readonly card: Card, knownIds: string[], { book = { lemmas: [], patterns: [] }, arrival = 0 }: { book?: LemmaBook; arrival?: number } = {}) {
        this.book = book;
        this.setup = defenceSetupOf(card, arrival);
        const { region, goal } = this.setup;
        this.full = new Solver(region, goal, allPatterns());
        const [alternative] = goal;
        if (goal.length === 1 && alternative.includes(EDGE) && alternative.length > 2) {
            this.anyStone = new Solver(region, alternative.filter(t => t !== EDGE).map(t => [t, EDGE]), allPatterns());
        }
        const everyStone = everyStoneOf(card, this.setup);
        if (everyStone) this.allStones = new Solver(region, everyStone, allPatterns());
        const known = knownIds.filter(id => id !== card.id).map(id => cardById.get(id)!).filter(Boolean);
        // Two groups with two empty cells in common are connected, but unless they make a bridge
        // the player still has to answer there: the line goes on.
        this.knownPatterns = patternsOf(known);
        this.inland = knownIds.includes('own-edge');
        this.known = new Solver(region, goal, this.knownPatterns, false, this.inland);
        this.known.lemmas = book.patterns;
    }

    get fingerprint(): string {
        return fingerprintOf(this.setup, this.allStones?.goal);
    }

    /** Judges every answer in the stored positions without a search, unless they are for another setup. */
    useAnswers(stored?: Answers[string]) {
        if (stored?.setup !== this.fingerprint) return;
        for (const [position, { wins, cuts }] of Object.entries(stored.positions)) {
            const state = Uint8Array.from(position, Number);
            wins.forEach((list, k) => {
                for (const i of emptyCells(state)) [this.full, this.allStones!][k].assume(withStone(state, i, RED), list.includes(i));
            });
            for (const { after, moves, pairs } of cuts ?? []) for (const i of after) this.storedCuts.set(withStone(state, i, RED).join(''), { moves, pairs });
        }
    }

    redWins(state: Uint8Array, toMove: Colour): boolean | undefined {
        return this.full.tryRedWins(state, toMove, BUDGET);
    }

    /** `redWins`, or undefined if that takes longer than `ms`. A later call goes on from there. */
    redWinsWithin(state: Uint8Array, toMove: Colour, ms: number): boolean | undefined {
        return winsBefore(this.full, state, toMove, performance.now() + ms);
    }

    /** Red's moves among `cells` that win, and those the solver could not decide. */
    redAnswers(state: Uint8Array, cells = emptyCells(state)): { wins: number[]; unknown: number[] } {
        const wins: number[] = [], unknown: number[] = [];
        for (const i of cells) {
            const result = this.redWins(withStone(state, i, RED), BLUE);
            if (result === true) wins.push(i);
            if (result === undefined) unknown.push(i);
        }
        return { wins, unknown };
    }

    /**
     * Whether Red's move is provably inferior: 'dead' if no stone there can matter, or else a
     * cell that touches every cell, red group and edge the move touches, and more; null if
     * neither.
     */
    inferior(before: Uint8Array, move: number): 'dead' | number | null {
        const alive = before.slice();
        this.full.fillDead(alive);
        if (alive[move] !== EMPTY) return 'dead';
        const { region, goal } = this.setup;
        // A pivot's B wants a stone on this very cell, and a ladder's clear cell wants it not Blue's.
        if (goal.some(terminals => terminals.includes(move) || terminals.includes(clear(move)))) return null;
        const group = redGroups(region, before);
        const touches = (cell: number) => new Set([
            ...region.nbrs[cell].filter(j => before[j] !== BLUE).map(j => before[j] === RED ? `g${group[j]}` : `${j}`),
            ...region.onEdge[cell] ? ['edge'] : [],
        ]);
        const mine = touches(move);
        for (const other of region.nbrs[move]) {
            if (before[other] !== EMPTY) continue;
            const theirs = touches(other);
            const covers = (a: Set<string>, b: Set<string>, self: number) => [...a].every(k => k === `${self}` || b.has(k));
            if (covers(mine, theirs, other) && !covers(theirs, mine, move)) return other;
        }
        return null;
    }

    /**
     * The known templates Red's move completes: those that join two groups, or a group to the edge,
     * and did not before. Bridges and edge template II, which nearly every move makes, are left out.
     */
    completed(before: Uint8Array, move: number): { pattern: string; carrier: number[] }[] {
        const had = new Set(this.known.joining(before).map(fit => fit.instance));
        return this.known.joining(withStone(before, move, RED))
            .filter(({ instance }) => !had.has(instance) && instance.pattern !== 'bridge' && instance.pattern !== 'edge-ii')
            .map(({ instance, carrier }) => ({ pattern: instance.pattern, carrier }));
    }

    /** After a losing answer: whether some of the stones to connect still reach the edge. */
    holdsSome(after: Uint8Array): boolean {
        return this.anyStone?.tryRedWins(after, BLUE, BUDGET) === true;
    }

    /**
     * After a losing answer: how Blue cuts Red off, by stones and by pairs of cells of which Red
     * gets only one. `moves` are numbered, Blue's first. Null if it is not found in `time`.
     *
     * Blue leaves Red the fewest moves that stop it from cutting next, and Red plays one. A Red move
     * and Blue's answer then become a pair wherever Blue still cuts whichever of the two Red takes,
     * unless a ladder is enough for Red.
     */
    blueCut(after: Uint8Array, time = CUT_TIME): Cut | null {
        const stored = this.storedCuts.get(after.join(''));
        if (stored) return stored;
        const { full } = this;
        const end = performance.now() + time;
        const lastMove = (s: Uint8Array) => full.connected(s) ? undefined : emptyCells(s).flatMap(move => {
            const t = withStone(s, move, BLUE);
            const cells = full.cut(t) ? [] : full.bridgeCut(t);
            return cells ? [{ move, cells }] : [];
        }).sort((a, b) => a.cells.length - b.cells.length)[0];
        const blueWins = (s: Uint8Array) => {
            let red: boolean | undefined;
            while (red === undefined && performance.now() < end) red = full.tryRedWins(s, RED, 100);
            return red === false;
        };
        let moves: number[] = [];
        let last: ReturnType<typeof lastMove>;
        for (let s = after; !(last = lastMove(s));) {
            const tries = [];
            for (const move of emptyCells(s)) {
                if (performance.now() > end) return null;
                const t = withStone(s, move, BLUE);
                tries.push({ move, t, replies: emptyCells(t).filter(i => !lastMove(withStone(t, i, RED))) });
            }
            const next = tries.sort((a, b) => a.replies.length - b.replies.length).find(({ t, replies }) => !replies.length || blueWins(t));
            if (!next) return null;
            const reply = next.replies[0] ?? lastMove(next.t)!.move;
            moves.push(next.move, reply);
            s = withStone(next.t, reply, RED);
        }
        moves.push(last.move);
        let pairs = last.cells.flatMap((x, k) => k % 2 ? [] : [[x, last.cells[k + 1]]]);
        // Below, only finished boards are checked, but Red reaches a ladder while cells are still empty.
        if (full.goal.flat().some(t => t < EDGE)) return { moves, pairs };
        const cuts = (moves: number[], pairs: number[][]) => {
            const s = after.slice();
            moves.forEach((i, k) => s[i] = k % 2 ? RED : BLUE);
            const holds = ([pair, ...rest]: number[][]): boolean => pair ? [pair, [...pair].reverse()].every(([red, blue]) => {
                s[red] = RED;
                s[blue] = BLUE;
                return holds(rest);
            }) : full.cut(s);
            return holds(pairs);
        };
        for (let k = 1; k < moves.length;) {
            const fewer = moves.filter((_, j) => j < k || j > k + 1), more = [...pairs, moves.slice(k, k + 2)];
            if (cuts(fewer, more)) [moves, pairs, k] = [fewer, more, 1];
            else k += 2;
        }
        for (const pair of pairs) {
            const fewer = pairs.filter(p => p !== pair);
            if (cuts(moves, fewer)) pairs = fewer;
        }
        return { moves, pairs };
    }

    /**
     * The answers that would have kept every stone of the template connected, if Red's move
     * does not and some would: the move connects what it must, but gives up more than it needs.
     * Those found within `ms`.
     */
    betterAnswers(before: Uint8Array, move: number, ms = 2000): number[] {
        const solver = this.allStones;
        if (!solver) return [];
        const end = performance.now() + ms;
        const wins = (i: number) => winsBefore(solver, withStone(before, i, RED), BLUE, end);
        return wins(move) === false ? emptyCells(before).filter(wins) : [];
    }

    /**
     * With Blue to move: is Red connected by what the player knows? Two threats that do not
     * overlap are not enough: Blue plays in one, and the player has to answer in the other.
     */
    knownStatus(state: Uint8Array): Known {
        return this.statusOf(this.setup.goal, state, 2);
    }

    /** The status for a goal, also trying to split it in two links up to `splits` deep. */
    private statusOf(goal: Goal, state: Uint8Array, splits: number): Known {
        const whole = this.settled(goal, state);
        if (whole.chain || whole.fork || !splits) return whole;
        for (const [one, other] of this.links2(goal, state)) {
            const a = this.statusOf(one, state, splits - 1);
            if (!settles(a)) continue;
            const b = this.statusOf(other, state, splits - 1);
            if (!settles(b)) continue;
            const area = new Set(areaOf(a));
            if (areaOf(b).some(i => area.has(i))) continue;
            return { chain: null, mustplay: [], fork: null, split: [a, b] };
        }
        return whole;
    }

    /**
     * Ways to split a goal in two links, through each red group x that is not one of its ends. With
     * several alternatives, such as a pivot's, one link joins x to a stone they name, or to the edge,
     * and the other is the goal with x in its place.
     */
    private links2(goal: Goal, state: Uint8Array): [Goal, Goal][] {
        const ends = [...new Set(goal.flat())].filter(t => t === EDGE || state[t] === RED);
        return middleStones(this.setup.region, state, ends).flatMap((x): [Goal, Goal][] => {
            if (goal.length === 1) return [[[[goal[0][0], x]], [[x, ...goal[0].slice(1)]]]];
            return ends.map(t => [[[t, x]], [...goal, ...goal.filter(a => a.includes(t)).map(a => a.map(end => end === t ? x : end))]]);
        });
    }

    /**
     * A position the player's lines proved: Red joins the goal's ends with `cells`, Blue owning
     * every other cell. Records it as lemmas, and returns those the player did not know yet.
     *
     * The solver first checks the claim, since Blue's tries settled by a ✓, or never tried
     * because a symmetric one was, may need cells no line used. It then gives Blue every cell
     * and stone the connection does not need, one at a time. Last, it
     * cuts the connection through each red group between its ends: if one link holds in some of
     * the cells and the other link in the rest, each link is a lemma too, cut again in turn.
     * Lemmas that the player's templates and earlier lemmas already chain are left out.
     *
     * It stops trying after `LEARN_MS`, or `ms` if less: the lemmas may then keep cells they do not need.
     */
    learn(state: Uint8Array, cells: number[], ms = LEARN_MS): Lemma[] {
        this.learnEnd = performance.now() + Math.min(ms, LEARN_MS);
        const stones = [...state.keys()].filter(i => state[i] === RED);
        const used = new Set(cells);
        for (const map of this.symmetries(state)) cells.forEach(c => used.add(map[c]));
        const whole = this.shrink(this.setup.goal, stones, [...used].filter(i => state[i] === EMPTY));
        if (!whole) return [];
        const found: Lemma[] = [];
        let splits = MAX_SPLITS;
        const record = (lemma: Shape) => {
            const canonical = this.canonical(lemma.stones, lemma.carrier);
            const isKnown = () => lemma.goal ? settles(this.statusOf(lemma.goal, canonical, 2)) : this.knownSolver([lemma.ends]).connection(canonical) !== null;
            if (isKnown()) return;
            for (const [one, two] of splits-- > 0 ? this.cuts(lemma) : []) {
                record(one);
                record(two);
                break;
            }
            // Its links usually chain it now, unless they take more links than the chain finder tries.
            if (isKnown()) return;
            if (this.book.lemmas.some(known => isStep(lemma, known))) return;
            const added = { ...lemma, number: (this.book.lemmas.at(-1)?.number ?? 0) + 1 };
            for (const step of this.book.lemmas.filter(known => isStep(known, added))) {
                this.book.lemmas.splice(this.book.lemmas.indexOf(step), 1);
                if (!step.goal) this.book.patterns.splice(this.book.patterns.findIndex(p => p.id === `lemma-${step.number}`), 1);
            }
            this.book.lemmas.push(added);
            if (!added.goal) this.book.patterns.push(this.patternOfLemma(added));
            found.push(added);
        };
        record(whole);
        return found;
    }

    /** Ways to cut a lemma in two links through a red group, or the edge, between its ends. */
    private *cuts(lemma: Shape): Generator<[Shape, Shape]> {
        const { region } = this.setup;
        const group = redGroups(region, this.canonical(lemma.stones, lemma.carrier));
        const node = (t: number) => group[t === EDGE ? region.edgeNode : t];
        const ends = lemma.goal ? lemma.ends.filter(t => lemma.stones.includes(t)) : lemma.ends;
        if (!lemma.goal && ends.length !== 2) return;
        const middles = new Map<number, number>();
        for (const i of lemma.stones) if (ends.every(t => node(t) !== node(i)) && !middles.has(node(i))) middles.set(node(i), i);
        // The stones touching the edge are in the edge's group: the edge stands for them.
        const edge = region.edgeNode;
        if (region.onEdge.some(Boolean) && !lemma.ends.includes(EDGE) && ends.every(t => node(t) !== edge)) middles.set(edge, EDGE);
        for (const m of middles.values()) {
            // With several goals, one link joins an end to m, and the other reaches a goal from m.
            const [a, b] = ends;
            const pairs: [Goal, Goal][] = lemma.goal ? ends.map(t => [[[t, m]], lemma.goal!.map(alternative => alternative.map(end => end === t ? m : end))])
                : [[[[a, m]], [[m, b]]]];
            for (const [one, two] of pairs) for (const [first, second] of [[one, two], [two, one]]) {
                const near = this.shrink(first, lemma.stones, lemma.carrier);
                if (!near) continue;
                const far = this.shrink(second, lemma.stones, lemma.carrier.filter(i => !near.carrier.includes(i)));
                if (far) yield first === one ? [near, far] : [far, near];
            }
        }
    }

    private learnEnd = 0;
    /**
     * The lemma that wins `goal` with some of `stones` and `carrier`: one that joins the red ends of
     * a single alternative if there is one, without the alternative's clear cells, which a chain
     * needs besides its links; or else one of the whole goal. Null if Red does not win to begin with.
     */
    private shrink(goal: Goal, stones: number[], carrier: number[]): Shape | null {
        if (goal.length === 1) return this.shrinkTo(goal, stones, carrier);
        const group = redGroups(this.setup.region, this.canonical(stones, carrier));
        const tried = new Set<string>();
        for (const alternative of goal) {
            const open = alternative.filter(t => t < EDGE).map(clear);
            const groups = new Map(alternative.filter(t => t >= EDGE).reverse().map(t => [group[t === EDGE ? this.setup.region.edgeNode : t], t]));
            const ends = [...groups.values()].reverse();
            const key = `${[...groups.keys()].sort()}|${open}`;
            if (tried.has(key) || groups.size < 2 || groups.has(-1) || open.some(i => !stones.includes(i) && !carrier.includes(i))) continue;
            tried.add(key);
            const lemma = this.shrinkTo([ends], stones, carrier.filter(i => !open.includes(i)));
            if (lemma) return lemma;
        }
        return this.shrinkTo(goal, stones, carrier);
    }

    /**
     * Blue takes each cell, then each stone but a single goal's ends, then each cell again, as long
     * as Red still wins.
     */
    private shrinkTo(goal: Goal, stones: number[], carrier: number[]): Shape | null {
        const solver = this.fullSolver(goal);
        const holds = (s: number[], c: number[]) => winsBefore(solver, this.canonical(s, c), BLUE, this.learnEnd) === true;
        if (!holds(stones, carrier)) return null;
        const drop = (list: number[], still: (rest: number[]) => boolean) =>
            list.reduce((kept, x) => still(kept.filter(y => y !== x)) ? kept.filter(y => y !== x) : kept, list);
        const fixed = goal.length === 1 ? goal[0].filter(t => t !== EDGE) : [];
        let cells = drop(carrier, c => holds(stones, c));
        const kept = [...fixed, ...drop(stones.filter(i => !fixed.includes(i)), s => holds([...fixed, ...s], cells))];
        if (kept.length < stones.length) cells = drop(cells, c => holds(kept, c));
        if (goal.length === 1) return { ends: goal[0], stones: kept, carrier: cells };
        const red = (i: number) => kept.includes(i), ours = (i: number) => red(i) || cells.includes(i);
        const within = goal.filter(alternative => alternative.every(t => t === EDGE || ours(t < EDGE ? clear(t) : t)));
        return { ends: [...new Set(within.flat().filter(t => t >= EDGE))], goal: within, stones: kept, carrier: cells };
    }

    /** Red wins `goal` by a lemma of several goals: each of its goals gives one of `goal`'s. */
    private goalLemma(goal: Goal, state: Uint8Array): Chain | null {
        const { region } = this.setup;
        const fits = this.book.lemmas.filter(lemma => lemma.goal && lemma.stones.every(i => state[i] === RED) && lemma.carrier.every(i => state[i] !== BLUE));
        if (!fits.length) return null;
        const group = redGroups(region, state);
        const names = (alternative: number[]) => new Set(alternative.map(t => t >= 0 && state[t] === RED ? `group ${group[t]}` : t === EDGE ? `group ${region.edgeNode}` : `${t}`));
        const goals = goal.map(names);
        const lemma = fits.find(lemma => lemma.goal!.map(names).every(won => goals.some(wanted => [...wanted].every(name => won.has(name)))));
        if (!lemma) return null;
        const carrier = lemma.carrier.filter(i => state[i] === EMPTY);
        return { carrier, links: [{ pattern: `lemma-${lemma.number}`, carrier, groups: [] }] };
    }

    /** The stones red, the carrier empty, every other cell Blue's. */
    private canonical(stones: number[], carrier: number[]): Uint8Array {
        const state = new Uint8Array(this.setup.region.size).fill(BLUE);
        for (const i of stones) state[i] = RED;
        for (const i of carrier) state[i] = EMPTY;
        return state;
    }

    /**
     * A lemma as a pattern, placed anywhere it fits, turned or mirrored. One with a cell next to
     * the edge may need the edge to join its groups, so it stays at the same distance from it.
     */
    private patternOfLemma(lemma: Lemma): Pattern {
        const { hexes, onEdge } = this.setup.region;
        const ends = lemma.ends.filter(t => t !== EDGE);
        return {
            id: `lemma-${lemma.number}`,
            kind: 'template',
            red: ends.map(i => hexes[i]),
            helpers: lemma.stones.filter(i => !ends.includes(i)).map(i => hexes[i]),
            carrier: lemma.carrier.map(i => hexes[i]),
            edge: lemma.ends.includes(EDGE),
            nearEdge: [...lemma.stones, ...lemma.carrier].some(i => onEdge[i]),
        };
    }

    /**
     * The cells of enough of Red's threats (`threatsOf`) that, wherever Blue plays outside the cells
     * they all need, one of them stays.
     */
    threatCover(state: Uint8Array): number[] {
        return [...new Set(cover(this.threatsOf(this.known, state)).flatMap(t => t.area))];
    }

    /**
     * If Red's move connects at once by adding links of fluent patterns and of at most one other:
     * the fluent ones it needs, and that other one, the first in the order the cards are taught.
     */
    practised(before: Uint8Array, move: number): { fluent: string[]; lesson: string | null } | null {
        const added = this.known.addedPatterns(before, move);
        const works = (patterns: string[]) => this.known.threat(before, move, p => patterns.includes(p)) !== null;
        let fluent = added.filter(p => this.fluent.has(p));
        const lesson = works(fluent) ? null : ['direct', ...CARDS.map(card => card.id)].find(p => added.includes(p) && !this.fluent.has(p) && works([...fluent, p]));
        if (lesson === undefined) return null;
        for (const p of [...fluent]) if (works([...fluent.filter(q => q !== p), ...lesson ? [lesson] : []])) fluent = fluent.filter(q => q !== p);
        return { fluent, lesson };
    }

    private fullSolver(goal: Goal): Solver {
        const key = `full${JSON.stringify(goal)}`;
        if (!this.links.has(key)) this.links.set(key, new Solver(this.setup.region, goal, allPatterns()));
        return this.links.get(key)!;
    }

    private knownSolver(goal: Goal): Solver {
        if (goal === this.setup.goal) return this.known;
        const key = JSON.stringify(goal);
        if (!this.links.has(key)) {
            const solver = new Solver(this.setup.region, goal, this.knownPatterns, false, this.inland);
            solver.lemmas = this.book.patterns;
            this.links.set(key, solver);
        }
        return this.links.get(key)!;
    }

    private settled(goal: Goal, state: Uint8Array): Known {
        const known = this.knownSolver(goal);
        const chain = known.connection(state) ?? this.goalLemma(goal, state);
        if (chain) return { chain, mustplay: [], fork: null, split: null };
        const threats = this.threatsOf(known, state);
        const must = emptyCells(state).filter(i => threats.every(t => t.area.includes(i)));
        if (threats.length && !must.length) return { chain: null, mustplay: [], fork: cover(threats), split: null };
        return { chain: null, mustplay: must, fork: null, split: null };
    }

    private parts = new Map<string, Part[]>();
    /**
     * The settled parts of a position, Blue to move: known templates, ladders with their escape and
     * lemmas, through cells apart, that join Red's groups, and without whose cells Red still wins if
     * the groups are joined. Blue gains nothing there: Red answers inside the part. Larger parts
     * first. A part that takes longer than `ms` to judge is left out.
     */
    settledParts(state: Uint8Array, ms = 2000): Part[] {
        const end = performance.now() + ms;
        const key = `${state.join('')}${this.book.patterns.length}`;
        let parts = this.parts.get(key);
        if (parts) return parts;
        parts = [];
        const { region, goal } = this.setup;
        const rest = state.slice();
        const links = this.known.joiningLinks(state).sort((a, b) => b.carrier.length - a.carrier.length);
        for (const { pattern, groups, carrier } of links) {
            if (performance.now() > end) break;
            if (!carrier.length || carrier.some(i => rest[i] !== EMPTY)) continue;
            const joined = region.joining([...parts.map(part => part.groups), groups]);
            const before = redGroups(region.joining(parts.map(part => part.groups)), state);
            if (groups.every(g => before[g] === before[groups[0]])) continue;
            const without = rest.slice();
            for (const i of carrier) without[i] = BLUE;
            if (new Solver(joined, goal, allPatterns()).tryRedWins(without, BLUE, PART_BUDGET) !== true) continue;
            for (const i of carrier) rest[i] = BLUE;
            parts.push({ pattern, carrier, groups });
        }
        this.parts.set(key, parts);
        return parts;
    }

    /** Red's moves that connect at once by adding only fluent links, each with the cells it needs. */
    private threatsOf(known: Solver, state: Uint8Array): { move: number; chain: Chain; area: number[] }[] {
        const threats: { move: number; chain: Chain; area: number[] }[] = [];
        if (!this.fluent.size) return threats;
        for (const m of emptyCells(state)) {
            const chain = known.threat(state, m, p => this.fluent.has(p));
            if (chain) threats.push({ move: m, chain, area: [m, ...chain.carrier] });
        }
        return threats;
    }

    /**
     * Blue's next intrusions, one per line the player must defend: every live cell inside the
     * mustplay of Red's threats (`threatsOf`), one per set of cells the position's symmetries swap.
     * With an empty mustplay, one live cell at random.
     */
    blueMoves(state: Uint8Array, mustplay: number[]): number[] {
        const alive = state.slice();
        this.full.fillDead(alive);
        const live = (i: number) => state[i] === EMPTY && alive[i] === EMPTY;
        const pool = mustplay.filter(live);
        if (pool.length === 0) {
            const any = [...state.keys()].filter(live);
            return [any[Math.floor(Math.random() * any.length)]];
        }
        return this.onePerSymmetry(state, pool);
    }

    /**
     * Blue's move when he plays a single line: the one that leaves Red the fewest right answers, as far as `ms`
     * allow. Those next to Red's last stone are judged first.
     */
    hardest(state: Uint8Array, mustplay: number[], last: number, ms = 2000): number {
        const end = performance.now() + ms;
        const near = new Set(this.setup.region.nbrs[last]);
        const moves = this.blueMoves(state, mustplay).sort((a, b) => +near.has(b) - +near.has(a));
        let best = moves[0], fewest = Infinity;
        for (const blue of moves) {
            const after = withStone(state, blue, BLUE);
            let right = 0;
            for (const i of emptyCells(after)) {
                if (this.redWinsWithin(withStone(after, i, RED), BLUE, end - performance.now())) right++;
                if (right >= fewest) break;
            }
            if (performance.now() > end) break;
            if (right < fewest) [best, fewest] = [blue, right];
            if (fewest === 1) break;
        }
        return best;
    }

    /**
     * The first intrusions to drill: the empty cells that are not dead and that every threat of
     * Red needs, a threat being a move that connects at once by adding only fluent links, and
     * that are in no settled part (`settledParts`). Elsewhere one of the threats stays. If every cell leaves one, the cells of the smallest threat, so
     * that the card keeps a check. One per set of cells the template's symmetries swap.
     */
    intrusions(): number[] {
        const { start } = this.setup;
        // A ladder creation template (a) is a ladder already: Red has nothing left to defend.
        if (this.full.connected(start)) return [];
        const alive = start.slice();
        this.full.fillDead(alive);
        const threats = cover(this.threatsOf(this.known, start));
        const cells = emptyCells(alive);
        const needed = cells.filter(i => threats.every(t => t.area.includes(i)));
        const settled = this.settledParts(start).flatMap(part => part.carrier);
        const open = needed.filter(i => !settled.includes(i));
        const hard = open.length ? open : needed;
        const pool = hard.length || !threats.length ? hard : cells.filter(i => threats[0].area.includes(i));
        return this.onePerSymmetry(start, pool);
    }

    /** One cell of `pool` for each set of its cells that the position's symmetries swap. A settled part may hold a cell but not its image. */
    private onePerSymmetry(state: Uint8Array, pool: number[]): number[] {
        const symmetries = this.symmetries(state);
        return pool.filter(i => !symmetries.some(map => map[i] < i && pool.includes(map[i])));
    }

    /** The maps of cells to cells that leave a position and the goal as they are. */
    symmetries(state: Uint8Array): number[][] {
        const { position, region, goal } = this.setup;
        const terminals = new Set(goal.flat().map(t => t < EDGE ? -2 - t : t));
        const same = (j: number | undefined, i: number) => j !== undefined && state[j] === state[i] && terminals.has(j) === terminals.has(i);
        const maps = [...placements(region.hexes[0], region.hexes, position.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES, position.edge ? 0 : undefined)]
            .map(move => region.hexes.map(h => region.at(move(h))));
        return maps.filter(map => map.every(same)) as number[][];
    }
}

/** Stones marked with an arrow, by the side they are connected to outside the diagram. */
export type Sides = Pick<Position, 'up' | 'down'>;

/** The arrows a player marks when placing a pattern's stones: no ↑ on a single stone, which is the one to connect anyway. */
export const marksOf = (position: Position): Sides => position.red.length > 1 ? position : { up: [], down: position.down };

export const markCount = (sides: Sides) => sides.up.length + sides.down.length;

/**
 * Whether a drawing is the template, anywhere on the board and either way round: the same stones
 * and the same carrier, or with `exact` false, a carrier that holds the template's. With `marks`,
 * the stones marked with an arrow must be the template's too, side for side, or with the sides
 * swapped where there is no edge.
 */
export const drawingMatches = (card: Card, stones: Hex[], carrier: Hex[], exact = true, marks?: Sides): boolean => {
    const position = positionFromHexboard(card.hexboard);
    const stoneKeys = new Set([...position.red, ...position.blue].map(hexKey));
    const wantedStones = position.red;
    const wantedCarrier = position.region.filter(h => !stoneKeys.has(hexKey(h)));
    if (stones.length !== wantedStones.length || (exact ? carrier.length !== wantedCarrier.length : carrier.length < wantedCarrier.length) || stones.length === 0) return false;
    const wantedMarks = marksOf(position);
    if (marks && markCount(marks) !== markCount(wantedMarks)) return false;
    const drawn = new Set([
        ...stones.map(h => `R${hexKey(h)}`), ...carrier.map(h => `C${hexKey(h)}`),
        ...(marks?.up ?? []).map(h => `U${hexKey(h)}`), ...(marks?.down ?? []).map(h => `D${hexKey(h)}`),
    ]);
    const sides = !marks ? [] : position.edge ? [['U', 'D']] : [['U', 'D'], ['D', 'U']];
    return [...placements(wantedStones[0], stones, position.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES, position.edge ? 0 : undefined)].some(move => {
        const has = (kind: string, list: Hex[]) => list.every(h => drawn.has(`${kind}${hexKey(move(h))}`));
        const markedAlike = ([up, down]: string[]) => has(up, wantedMarks.up) && has(down, wantedMarks.down);
        return has('R', wantedStones) && has('C', wantedCarrier) && (!marks || sides.some(markedAlike));
    });
};

/** Another ladder escape of the card's row that the drawing shows, its → cells on the card's, its other cells all drawn; none if the drawing is the card's. */
export const otherEscape = (card: Card, stones: Hex[], carrier: Hex[]) => {
    const drawn = new Set(carrier.map(hexKey));
    const placed = new Set(stones.map(hexKey));
    const plusOf = (other: Card) => {
        const position = positionOf(other);
        const plus = position.region.filter(h => position.labels.get(hexKey(h)) === '→');
        return { position, plus, low: plus.reduce((a, h) => h.r < a.r ? h : a) };
    };
    const mine = plusOf(card);
    const found = [card, ...CARDS].find(other => {
        if (other.kind !== 'escape' || other.category !== card.category) return false;
        const { position, plus, low } = plusOf(other);
        if (plus.length !== mine.plus.length) return false;
        const at = (h: Hex) => hexKey({ c: h.c + mine.low.c - low.c, r: h.r + mine.low.r - low.r });
        const red = new Set(position.red.map(at));
        return red.size === placed.size && [...red].every(k => placed.has(k))
            && position.region.every(h => red.has(at(h)) || drawn.has(at(h)) || position.labels.has(hexKey(h)));
    });
    return found === card ? undefined : found;
};

/** Whether a ladder coming in by the + cells `plus` escapes through the drawn cells, with the escape card's stones; undefined if the solver cannot tell. */
export const drawnEscapeWins = (card: Card, carrier: Hex[], plus: Hex[]): boolean | undefined => {
    const [claim] = card.claims;
    if (!('escape' in claim)) return false;
    const diagram = positionOf(card);
    const cells = [...carrier, ...diagram.red, ...diagram.blue];
    const grounded = (claim.grounded ?? []).map(name => hexOf(diagram, name));
    const escape = escapeIn(card.id, { ...diagram, hexes: cells, region: cells }, plus, grounded, claim.shift ?? 0, claim.switchback);
    if (!escape) return false;
    const results = escape.arrivals.map(({ start, goal }) => new Solver(escape.region, goal, allPatterns()).tryRedWins(start, BLUE, 10 * BUDGET));
    return results.includes(false) ? false : results.includes(undefined) ? undefined : true;
};

/**
 * Whether Red, Blue to move, connects a drawing's stones in its cells, with the card's Blue
 * stones and arrowed cells: the two sides its arrows mark, or else every stone.
 */
export const drawingWins = (card: Card, stones: Hex[], carrier: Hex[], marks: Sides): boolean | undefined => {
    const diagram = positionOf(card);
    const region = [...stones, ...carrier, ...diagram.blue];
    const drawn = new Set(region.map(hexKey));
    const position: Position = {
        ...diagram,
        region,
        red: stones,
        ...marks,
        terminals: markCount(marks) ? [...marks.up, ...marks.down] : stones,
        joined: [marks.up, marks.down],
        ladders: diagram.ladders.map(({ arrow, cells }) => ({ arrow, cells: cells.filter(h => drawn.has(hexKey(h))) })).filter(ladder => ladder.cells.length),
    };
    const problem = problemOf(position);
    return new Solver(problem.region, problem.goal, allPatterns()).tryRedWins(problem.state, BLUE, BUDGET);
};
