/*
 * The trainer's judgements about one card: whether a move keeps Red connected, whether Red is
 * now connected by templates the player knows, and where Blue intrudes next. Runs in a worker.
 */

import { type Card, CARDS, cardById, problemById, PROVEN, PROVEN_OFFLINE, SILENT_ESCAPES } from './cards.js';
import { ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey } from './geometry.js';
import { BLUE, type Chain, clear, type Colour, EDGE, EMPTY, type Goal, type Pattern, type Proof, RED, redGroups, Region, Solver } from './solver.js';
import { escapeOf } from './ladders.js';
import { goalOf, laddersOf, patternOf, type Position, positionFromHexboard, problemOf, regionOf, sidesOf } from './template.js';

/** Positions a judgement may search before the trainer says it cannot tell. */
export const BUDGET = 20000;

export interface Setup {
    position: Position;
    region: Region;
    start: Uint8Array;
    goal: Goal;
}

/** Stones A and B of an edge template that connects either one to the edge, at Red's choice. */
const choiceOf = (card: Card, position: Position): Hex[] | null => {
    const stones = ['A', 'B'].map(label => position.red.find(h => position.labels.get(hexKey(h)) === label));
    return card.category === 'Edge templates' && stones.every(Boolean) ? stones as Hex[] : null;
};

/** `side`: which ladder of a ladder creation template Red gets, when Red picks the side (`sidesOf`). */
export const setupOf = (card: Card, side = 0): Setup => {
    const position = positionFromHexboard(card.hexboard);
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
    const labelled = (label: string) => region.hexes.findIndex(h => position.labels.get(hexKey(h)) === label);
    const choice = choiceOf(card, position);
    const goal: Goal = card.kind === 'pivot' ? [[labelled('A'), EDGE], [labelled('B'), EDGE]]
        : choice ? [[region.at(choice[0])!, EDGE]] : goalOf(position, region, side);
    return { position, region, start, goal };
};

/**
 * The position a defence starts from: one of the card's proof positions (`arrival`, an index into
 * its arrivals). For a ladder creation template, that picks the ladder Red gets. For a ladder
 * escape, it is where the ladder arrives, with the ladder's earlier stones. In the proof a cell of
 * the region that the arrival does not use is Blue's, even on the ladder's row: here Red owns it,
 * as in a game.
 */
export const defenceSetupOf = (card: Card, arrival = 0): Setup => {
    const escape = card.kind === 'escape' ? escapeOf(card) : null;
    if (!escape) return setupOf(card, arrival);
    const diagram = positionFromHexboard(card.hexboard);
    const { region } = escape;
    const { goal, ladder } = escape.arrivals[arrival];
    const start = escape.arrivals[arrival].start.slice();
    for (const i of ladder.red.map(h => region.at(h)).filter(i => i !== undefined)) if (start[i] === BLUE) start[i] = RED;
    const outside = (h: Hex) => region.at(h) === undefined;
    const stone = region.hexes[goal[0][0]];
    const hexes = new Map([...diagram.hexes, ...region.hexes, ...ladder.red, ...ladder.blue].map(h => [hexKey(h), h]));
    const position: Position = {
        ...diagram,
        hexes: [...hexes.values()],
        red: [...diagram.red, ...ladder.red.filter(outside)],
        blue: [...diagram.blue, ...ladder.blue.filter(outside)],
        labels: new Map([...diagram.labels, [hexKey(stone), '↑']]),
        terminals: [stone],
        up: [stone],
        down: [],
    };
    return { position, region, start, goal };
};

/**
 * Every template, pivot and proven ladder escape card, as patterns for the chain finder. A
 * template that connects any one of several stones is no link between them, so it is left out.
 */
const patternsOf = (cards: Card[]): Pattern[] => cards
    .filter(card => card.category !== 'Ladder escapes' || PROVEN.has(card.id))
    .map(lemmaOf).filter(p => p !== null);
let full: Pattern[] | undefined;
/** What the full solver knows: templates proven only offline have no card, but are lemmas too. */
export const allPatterns = () => full ??= patternsOf([...CARDS, ...SILENT_ESCAPES, ...[...PROVEN_OFFLINE].map(id => problemById.get(id)!)]);

/** A card as a pattern for the chain finder, if it is a pivot, a ladder escape or a template that connects all its stones, not stones joined outside it. */
export const lemmaOf = (card: Card): Pattern | null => {
    const escape = escapeOf(card);
    if (escape) return escape.pattern;
    const position = positionFromHexboard(card.hexboard);
    if (card.kind === 'pivot') {
        const labelled = (label: string) => position.region.find(h => position.labels.get(hexKey(h)) === label)!;
        const a = labelled('A');
        return { ...patternOf(card.id, position), red: [a], helpers: position.red.filter(h => hexKey(h) !== hexKey(a)), pivot: labelled('B') };
    }
    const choice = choiceOf(card, position);
    if (card.kind === 'template' && choice) return { ...patternOf(card.id, position), red: [choice[0]], helpers: [choice[1]] };
    return card.kind === 'template' && position.up.length < 2 && position.down.length < 2 && !laddersOf(position).length ? patternOf(card.id, position) : null;
};

/**
 * The positions a template's stored proofs are about: one for a template or a pivot,
 * several for a ladder escape (see ladders.ts). `cells`: those the minimality proofs test.
 */
export const proofSetupOf = (card: Card): { region: Region; arrivals: { start: Uint8Array; goal: Goal }[]; cells: number[]; paths?: Map<number, number[]> } => {
    const escape = escapeOf(card);
    if (escape) return { region: escape.region, arrivals: escape.arrivals, cells: escape.own, paths: escape.paths };
    const { position, region, start, goal } = setupOf(card);
    const sides = Array.from({ length: sidesOf(position) }, (_, side) => side ? setupOf(card, side).goal : goal);
    const goals = choiceOf(card, position)?.map(h => [[region.at(h)!, EDGE]] as Goal) ?? sides;
    return { region, arrivals: goals.map(goal => ({ start, goal })), cells: [...start.keys()] };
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
     * Once the player knows forks of direct connections: two cells that each connect Red at
     * once, so Blue cannot stop both. Forks of threats that need templates are left to the player.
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
    stones: number[];
    carrier: number[];
}

/** The lemmas of one card, shared by its engines: as the player sees them, and as patterns for the chain finder. */
export interface LemmaBook {
    lemmas: Lemma[];
    patterns: Pattern[];
}

/** The most cuts one `learn` tries, so that the solver's checks stay quick. */
const MAX_SPLITS = 8;

/**
 * Whether `step` is what is left of `lemma` once Blue plays in its carrier and Red answers: the
 * same ends, every stone of `lemma`, and no cell outside it. A player who knows `lemma` knows it.
 */
const isStep = (step: Omit<Lemma, 'number'>, lemma: Omit<Lemma, 'number'>): boolean => {
    const cells = new Set([...lemma.stones, ...lemma.carrier]);
    return step.ends.length === lemma.ends.length && step.ends.every(t => lemma.ends.includes(t))
        && lemma.stones.every(i => step.stones.includes(i)) && step.carrier.every(i => cells.has(i));
};

const areaOf = (known: Known): number[] => known.chain?.carrier
    ?? known.fork?.flatMap(t => [t.move, ...t.chain.carrier])
    ?? known.split!.flatMap(areaOf);

export class CardEngine {
    readonly setup: Setup;
    private full: Solver;
    private known: Solver;
    private forks: boolean;
    private knownPatterns: Pattern[];
    /** Solvers for the links of a split, by goal and by what they know. */
    private links = new Map<string, Solver>();
    /** For a template with helper stones: the solver whose goal connects every stone. */
    private allStones?: Solver;
    /** For an edge template with several stones to connect: any one of them reaching the edge. */
    private anyStone?: Solver;

    /** `link`: a goal in place of the card's, for one link of a split. */
    constructor(readonly card: Card, knownIds: string[], link?: Goal, readonly book: LemmaBook = { lemmas: [], patterns: [] }, arrival = 0) {
        const setup = defenceSetupOf(card, arrival);
        this.setup = link ? { ...setup, goal: link } : setup;
        const { region, goal } = this.setup;
        this.full = new Solver(region, goal, allPatterns());
        const { position } = this.setup;
        const [alternative] = goal;
        if (!link && goal.length === 1 && alternative.includes(EDGE) && alternative.length > 2) {
            this.anyStone = new Solver(region, alternative.filter(t => t !== EDGE).map(t => [t, EDGE]), allPatterns());
        }
        if (!link && card.kind === 'template' && goal.length === 1 && position.red.length > position.terminals.length) {
            const stones = position.red.map(h => region.at(h)!);
            this.allStones = new Solver(region, [position.edge ? [...stones, EDGE] : stones], allPatterns());
        }
        const known = knownIds.filter(id => id !== card.id).map(id => cardById.get(id)!).filter(Boolean);
        // Two groups with two empty cells in common are connected, but unless they make a bridge
        // the player still has to answer there: the line goes on.
        this.knownPatterns = patternsOf(known);
        this.known = new Solver(region, goal, this.knownPatterns, false);
        this.known.lemmas = book.patterns;
        this.forks = known.some(card => card.id === 'direct-fork');
    }

    redWins(state: Uint8Array, toMove: Colour): boolean | undefined {
        return this.full.tryRedWins(state, toMove, BUDGET);
    }

    /** Red's moves that win, and those the solver could not decide. */
    redAnswers(state: Uint8Array): { wins: number[]; unknown: number[] } {
        const wins: number[] = [], unknown: number[] = [];
        for (let i = 0; i < state.length; i++) {
            if (state[i] !== EMPTY) continue;
            const s = state.slice();
            s[i] = RED;
            const result = this.redWins(s, BLUE);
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
     * The known templates Red's move completes: stones and helpers all red, the move among them,
     * nothing blue in the carrier, and joining groups that touch neither each other nor the edge. Bridges and edge
     * template II, which nearly every move makes, are left out.
     */
    completed(before: Uint8Array, move: number): { pattern: string; carrier: number[] }[] {
        const after = before.slice();
        after[move] = RED;
        const { region } = this.setup;
        const group = redGroups(region, after);
        const edgeGroups = new Set(region.hexes.map((_, i) => i).filter(i => region.onEdge[i] && after[i] === RED).map(i => group[i]));
        return this.known.instances.filter(instance => {
            if (instance.pattern === 'bridge' || instance.pattern === 'edge-ii') return false;
            const stones = [...instance.red, ...instance.helpers];
            if (!stones.includes(move) || stones.some(i => after[i] !== RED)) return false;
            if (instance.carrier.some(i => after[i] === BLUE)) return false;
            const joined = new Set(instance.red.map(i => group[i]));
            const reachesEdge = instance.edge && ![...joined].some(g => edgeGroups.has(g));
            return joined.size > 1 || reachesEdge;
        }).map(instance => ({ pattern: instance.pattern, carrier: instance.carrier.filter(i => after[i] === EMPTY) }));
    }

    /** After a losing answer: whether some of the stones to connect still reach the edge. */
    holdsSome(after: Uint8Array): boolean {
        return this.anyStone?.tryRedWins(after, BLUE, BUDGET) === true;
    }

    /**
     * The answers that would have kept every stone of the template connected, if Red's move
     * does not and some would: the move connects what it must, but gives up more than it needs.
     */
    betterAnswers(before: Uint8Array, move: number): number[] {
        const solver = this.allStones;
        if (!solver) return [];
        const after = before.slice();
        after[move] = RED;
        if (solver.tryRedWins(after, BLUE, BUDGET) !== false) return [];
        return [...before.keys()].filter(i => {
            if (before[i] !== EMPTY) return false;
            const s = before.slice();
            s[i] = RED;
            return solver.tryRedWins(s, BLUE, BUDGET) === true;
        });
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
        const whole = this.settled(this.knownSolver(goal), state);
        if (whole.chain || whole.fork || !splits || goal.length !== 1) return whole;
        for (const [one, other] of this.links2(goal, state)) {
            const a = this.statusOf(one, state, splits - 1);
            if (!a.chain && !a.fork && !a.split) continue;
            const b = this.statusOf(other, state, splits - 1);
            if (!b.chain && !b.fork && !b.split) continue;
            const area = new Set(areaOf(a));
            if (areaOf(b).some(i => area.has(i))) continue;
            return { chain: null, mustplay: [], fork: null, split: [a, b] };
        }
        return whole;
    }

    /** Ways to split a goal in two links, through each red group that is not one of its ends. */
    private links2(goal: Goal, state: Uint8Array): [Goal, Goal][] {
        if (goal.length !== 1) return [];
        const { region } = this.setup;
        const [[first, ...rest]] = goal;
        const group = redGroups(region, state);
        const ends = new Set(goal[0].map(t => group[t === EDGE ? region.edgeNode : t]));
        const middles = new Map<number, number>();
        state.forEach((c, i) => c === RED && !ends.has(group[i]) && !middles.has(group[i]) && middles.set(group[i], i));
        return [...middles.values()].map(x => [[[first, x]], [[x, ...rest]]]);
    }

    /**
     * For a defence in two steps: two links and an area for the first, such that Red still wins
     * the second outside it; null if the solver finds none. The area is every cell Blue cannot
     * own without breaking the first link, taken one cell at a time.
     */
    splitPlan(state: Uint8Array): { links: [Goal, Goal]; area: number[] } | null {
        for (const pair of this.links2(this.setup.goal, state)) {
            for (const [one, other] of [pair, [pair[1], pair[0]]]) {
                const solver = this.fullSolver(one);
                if (solver.tryRedWins(state, BLUE, BUDGET) !== true) continue;
                const without = state.slice();
                for (let i = 0; i < without.length; i++) {
                    if (without[i] !== EMPTY) continue;
                    without[i] = BLUE;
                    if (solver.tryRedWins(without, BLUE, BUDGET) !== true) without[i] = EMPTY;
                }
                const area = [...without.keys()].filter(i => without[i] === EMPTY);
                const outside = state.map((c, i) => area.includes(i) ? BLUE : c);
                if (this.fullSolver(other).tryRedWins(outside, BLUE, BUDGET) === true) return { links: [one, other], area };
            }
        }
        return null;
    }

    /**
     * A link through a red group that the player's templates and lemmas already settle, how, its
     * area, and the other link, which Red still wins outside that area; null if none.
     */
    settledLink(state: Uint8Array): { known: Known; area: number[]; other: Goal } | null {
        for (const pair of this.links2(this.setup.goal, state)) {
            for (const [one, other] of [pair, [pair[1], pair[0]]]) {
                const known = this.statusOf(one, state, 1);
                if (!known.chain && !known.fork && !known.split) continue;
                const area = areaOf(known).filter(i => state[i] === EMPTY);
                const outside = state.map((c, i) => area.includes(i) ? BLUE : c);
                if (this.fullSolver(other).tryRedWins(outside, BLUE, BUDGET) === true) return { known, area, other };
            }
        }
        return null;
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
     */
    learn(goal: Goal, state: Uint8Array, cells: number[]): Lemma[] {
        if (goal.length !== 1) return [];
        const stones = [...state.keys()].filter(i => state[i] === RED);
        const used = new Set(cells);
        for (const map of this.symmetries(state)) cells.forEach(c => used.add(map[c]));
        const whole = this.shrink(goal[0], stones, [...used].filter(i => state[i] === EMPTY));
        if (!whole) return [];
        const found: Lemma[] = [];
        let splits = MAX_SPLITS;
        const record = (lemma: Omit<Lemma, 'number'>) => {
            const canonical = this.canonical(lemma.stones, lemma.carrier);
            const known = this.knownSolver([lemma.ends]);
            const isKnown = () => known.connected(canonical) || known.chain(canonical) !== null;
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
                this.book.patterns.splice(this.book.patterns.findIndex(p => p.id === `lemma-${step.number}`), 1);
            }
            this.book.lemmas.push(added);
            this.book.patterns.push(this.patternOfLemma(added));
            found.push(added);
        };
        record(whole);
        return found;
    }

    /** Ways to cut a lemma in two links through a red group, or the edge, between its ends. */
    private *cuts(lemma: Omit<Lemma, 'number'>): Generator<[Omit<Lemma, 'number'>, Omit<Lemma, 'number'>]> {
        if (lemma.ends.length !== 2) return;
        const { region } = this.setup;
        const [a, b] = lemma.ends;
        const group = redGroups(region, this.canonical(lemma.stones, lemma.carrier));
        const node = (t: number) => group[t === EDGE ? region.edgeNode : t];
        const middles = new Map<number, number>();
        for (const i of lemma.stones) if (node(i) !== node(a) && node(i) !== node(b) && !middles.has(node(i))) middles.set(node(i), i);
        // The stones touching the edge are in the edge's group: the edge stands for them.
        const edge = region.edgeNode;
        if (region.onEdge.some(Boolean) && node(a) !== edge && node(b) !== edge) middles.set(edge, EDGE);
        for (const m of middles.values()) {
            for (const [first, second] of [[[a, m], [m, b]], [[m, b], [a, m]]]) {
                const one = this.shrink(first, lemma.stones, lemma.carrier);
                if (!one) continue;
                const two = this.shrink(second, lemma.stones, lemma.carrier.filter(i => !one.carrier.includes(i)));
                if (two) yield first[0] === a ? [one, two] : [two, one];
            }
        }
    }

    /**
     * The lemma joining `ends` with some of `stones` and `carrier`: Blue takes each cell, then
     * each stone but the ends, then each cell again, as long as Red still wins. Null if Red does
     * not win to begin with.
     */
    private shrink(ends: number[], stones: number[], carrier: number[]): Omit<Lemma, 'number'> | null {
        const solver = this.fullSolver([ends]);
        const holds = (s: number[], c: number[]) => solver.tryRedWins(this.canonical(s, c), BLUE, BUDGET) === true;
        if (!holds(stones, carrier)) return null;
        const drop = (list: number[], still: (rest: number[]) => boolean) =>
            list.reduce((kept, x) => still(kept.filter(y => y !== x)) ? kept.filter(y => y !== x) : kept, list);
        const fixed = ends.filter(t => t !== EDGE);
        let cells = drop(carrier, c => holds(stones, c));
        const kept = [...fixed, ...drop(stones.filter(i => !fixed.includes(i)), s => holds([...fixed, ...s], cells))];
        if (kept.length < stones.length) cells = drop(cells, c => holds(kept, c));
        return { ends, stones: kept, carrier: cells };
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
            red: ends.map(i => hexes[i]),
            helpers: lemma.stones.filter(i => !ends.includes(i)).map(i => hexes[i]),
            carrier: lemma.carrier.map(i => hexes[i]),
            edge: lemma.ends.includes(EDGE),
            nearEdge: [...lemma.stones, ...lemma.carrier].some(i => onEdge[i]),
        };
    }

    /**
     * The cells of enough of Red's known threats that, wherever Blue plays outside the cells
     * they all need, one of them stays.
     */
    threatCover(state: Uint8Array): number[] {
        const areas = this.threatsOf(this.known, state).map(t => [t.move, ...t.chain.carrier]).sort((a, b) => a.length - b.length);
        if (!areas.length) return [];
        const chosen = [areas[0]];
        let left = areas[0];
        for (let next; (next = areas.find(area => left.some(c => !area.includes(c))));) {
            chosen.push(next);
            left = left.filter(c => next.includes(c));
        }
        return [...new Set(chosen.flat())];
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
            const solver = new Solver(this.setup.region, goal, this.knownPatterns, false);
            solver.lemmas = this.book.patterns;
            this.links.set(key, solver);
        }
        return this.links.get(key)!;
    }

    private settled(known: Solver, state: Uint8Array): Known {
        if (known.connected(state)) return { chain: known.reachedChain(state), mustplay: [], fork: null, split: null };
        const chain = known.chain(state);
        if (chain) return { chain, mustplay: [], fork: null, split: null };
        const threats = this.threatsOf(known, state);
        const direct = threats.filter(t => !t.chain.links.length);
        if (this.forks && direct.length > 1) return { chain: null, mustplay: [], fork: direct.slice(0, 2), split: null };
        const areas = threats.map(t => [t.move, ...t.chain.carrier]);
        const must = [...state.keys()].filter(i => state[i] === EMPTY && areas.every(area => area.includes(i)));
        return { chain: null, mustplay: must.length ? must : [...new Set(areas.flat())], fork: null, split: null };
    }

    private threatsOf(known: Solver, state: Uint8Array): { move: number; chain: Chain }[] {
        const threats: { move: number; chain: Chain }[] = [];
        for (let m = 0; m < state.length; m++) {
            if (state[m] !== EMPTY) continue;
            const s = state.slice();
            s[m] = RED;
            const threat = known.connected(s) ? known.reachedChain(s) : known.chain(s);
            if (threat) threats.push({ move: m, chain: threat });
        }
        return threats;
    }

    /**
     * Blue's next intrusions, one per line the player must defend: every live cell inside the
     * mustplay of Red's known threats, one per set of cells the position's symmetries swap.
     * With no known threat, one live cell at random.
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
        const symmetries = this.symmetries(state);
        return pool.filter(i => symmetries.every(map => map[i] >= i));
    }

    /**
     * The first intrusions to drill: every empty cell of the template that is not dead, one per
     * set of cells the template's symmetries swap.
     */
    intrusions(): number[] {
        const alive = this.setup.start.slice();
        this.full.fillDead(alive);
        const symmetries = this.symmetries(this.setup.start);
        return [...alive.keys()].filter(i => alive[i] === EMPTY && symmetries.every(map => map[i] >= i));
    }

    /** The maps of cells to cells that leave a position and the goal as they are. */
    private symmetries(state: Uint8Array): number[][] {
        const { position, region, goal } = this.setup;
        const terminals = new Set(goal.flat().map(t => t < EDGE ? -2 - t : t));
        const result: number[][] = [];
        for (const transform of position.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES) {
            const moved = region.hexes.map(transform);
            for (const target of region.hexes) {
                const dc = target.c - moved[0].c, dr = target.r - moved[0].r;
                if (position.edge && dr !== 0) continue;
                const map = moved.map(h => region.at({ c: h.c + dc, r: h.r + dr }));
                const same = (j: number | undefined, i: number) =>
                    j !== undefined && state[j] === state[i] && terminals.has(j) === terminals.has(i);
                if (map.every(same)) result.push(map as number[]);
            }
        }
        return result;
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
    for (const transform of position.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES) {
        const s = wantedStones.map(transform), c = wantedCarrier.map(transform);
        const u = wantedMarks.up.map(transform), d = wantedMarks.down.map(transform);
        for (const target of stones) {
            const dc = target.c - s[0].c, dr = position.edge ? 0 : target.r - s[0].r;
            if (position.edge && target.r !== s[0].r) continue;
            const moved = (h: Hex) => hexKey({ c: h.c + dc, r: h.r + dr });
            const markedAlike = ([up, down]: string[]) => u.every(h => drawn.has(`${up}${moved(h)}`)) && d.every(h => drawn.has(`${down}${moved(h)}`));
            if (s.every(h => drawn.has(`R${moved(h)}`)) && c.every(h => drawn.has(`C${moved(h)}`)) && (!marks || sides.some(markedAlike))) return true;
        }
    }
    return false;
};

/**
 * Whether Red, Blue to move, connects a drawing's stones in its cells, with the card's Blue
 * stones and arrowed cells: the two sides its arrows mark, or else every stone.
 */
export const drawingWins = (card: Card, stones: Hex[], carrier: Hex[], marks: Sides): boolean | undefined => {
    const diagram = positionFromHexboard(card.hexboard);
    const red = new Set(diagram.red.map(hexKey));
    const labels = new Map([...diagram.labels].filter(([k]) => !red.has(k)));
    marks.up.forEach(h => labels.set(hexKey(h), '↑'));
    marks.down.forEach(h => labels.set(hexKey(h), '↓'));
    const position: Position = {
        ...diagram,
        region: [...stones, ...carrier, ...diagram.blue],
        red: stones,
        labels,
        ...marks,
        terminals: markCount(marks) ? [...marks.up, ...marks.down] : stones,
    };
    const problem = problemOf(position);
    return new Solver(problem.region, problem.goal, allPatterns()).tryRedWins(problem.state, BLUE, BUDGET);
};
