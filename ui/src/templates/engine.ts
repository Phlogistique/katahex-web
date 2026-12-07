/*
 * The trainer's judgements about one card: whether a move keeps Red connected, whether Red is
 * now connected by templates the player knows, and where Blue intrudes next. Runs in a worker.
 */

import { type Card, CARDS, cardById } from './cards.js';
import { ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey } from './geometry.js';
import { BLUE, type Chain, type Colour, EDGE, EMPTY, type Goal, type Pattern, RED, Region, Solver } from './solver.js';
import { patternOf, type Position, positionFromHexboard } from './template.js';

/** Positions a judgement may search before the trainer says it cannot tell. */
export const BUDGET = 20000;

export interface Setup {
    position: Position;
    region: Region;
    start: Uint8Array;
    goal: Goal;
}

export const setupOf = (card: Card): Setup => {
    const position = positionFromHexboard(card.hexboard);
    // A sequence plays out on the whole diagram, its numbered stones not yet placed.
    if (card.kind === 'sequence') {
        const numbered = new Set([...position.labels].filter(([, label]) => /^\d+$/.test(label)).map(([k]) => k));
        position.red = position.red.filter(h => !numbered.has(hexKey(h)));
        position.blue = position.blue.filter(h => !numbered.has(hexKey(h)));
    }
    const region = new Region(position.region, position.edge);
    const start = new Uint8Array(region.size);
    for (const h of position.red) start[region.at(h)!] = RED;
    for (const h of position.blue) start[region.at(h)!] = BLUE;
    const cell = (h: Hex) => region.at(h)!;
    let goal: Goal;
    if (card.kind === 'pivot') {
        const labelled = (label: string) => region.hexes.findIndex(h => position.labels.get(hexKey(h)) === label);
        goal = [[labelled('A'), EDGE], [labelled('B'), EDGE]];
    } else {
        const terminals = position.terminals.map(cell);
        goal = [position.edge ? [...terminals, EDGE] : terminals];
    }
    return { position, region, start, goal };
};

/** Every template card, as patterns for the chain finder. All are proven templates. */
const patternsOf = (cards: Card[]): Pattern[] =>
    cards.filter(card => card.kind === 'template').map(card => patternOf(card.id, positionFromHexboard(card.hexboard)));

export interface Known {
    chain: Chain | null;
    /** With Blue to move: where Blue must play to stop Red's known one-move connections. */
    mustplay: number[];
    /** Red is connected, by stones or by known templates, whatever Blue does. */
    done: boolean;
}

export class CardEngine {
    readonly setup: Setup;
    private full: Solver;
    private known: Solver;

    constructor(readonly card: Card, knownIds: string[]) {
        this.setup = setupOf(card);
        const { region, goal } = this.setup;
        this.full = new Solver(region, goal, patternsOf(CARDS));
        const known = knownIds.filter(id => id !== card.id).map(id => cardById.get(id)!).filter(Boolean);
        const knowsBridge = known.some(c => c.id === 'bridge') && known.some(c => c.id === 'edge-ii');
        this.known = new Solver(region, goal, patternsOf(known), knowsBridge);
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

    /** With Blue to move: is Red connected by what the player knows? */
    knownStatus(state: Uint8Array): Known {
        if (this.known.connected(state)) return { chain: { carrier: [], links: [] }, mustplay: [], done: true };
        const chain = this.known.chain(state);
        if (chain) return { chain, mustplay: [], done: true };
        let must: number[] | null = null;
        for (let m = 0; m < state.length; m++) {
            if (state[m] !== EMPTY) continue;
            const s = state.slice();
            s[m] = RED;
            const threat = this.known.connected(s) ? [] : this.known.chain(s)?.carrier;
            if (threat === undefined) continue;
            const area = new Set([m, ...threat]);
            must = (must ?? [...state.keys()].filter(i => state[i] === EMPTY)).filter(i => area.has(i));
        }
        return { chain: null, mustplay: must ?? [], done: must !== null && must.length === 0 };
    }

    /**
     * Blue's next intrusion: inside the mustplay of Red's known threats when there is one, so
     * that the move has to be answered; never a dead cell.
     */
    blueMove(state: Uint8Array, mustplay: number[]): number {
        const alive = state.slice();
        this.full.fillDead(alive);
        const live = (i: number) => state[i] === EMPTY && alive[i] === EMPTY;
        const pool = mustplay.filter(live);
        const candidates = pool.length ? pool : [...state.keys()].filter(live);
        return candidates[Math.floor(Math.random() * candidates.length)];
    }

    /** The first intrusions to drill: every empty cell of the template that is not dead. */
    intrusions(): number[] {
        const alive = this.setup.start.slice();
        this.full.fillDead(alive);
        return [...alive.keys()].filter(i => alive[i] === EMPTY);
    }
}

/**
 * Whether a drawing is the template, anywhere on the board and either way round: the same stones
 * and the same carrier.
 */
export const drawingMatches = (card: Card, stones: Hex[], carrier: Hex[]): boolean => {
    const position = positionFromHexboard(card.hexboard);
    const stoneKeys = new Set(position.red.map(hexKey));
    const wantedStones = position.red;
    const wantedCarrier = position.region.filter(h => !stoneKeys.has(hexKey(h)));
    if (stones.length !== wantedStones.length || carrier.length !== wantedCarrier.length || stones.length === 0) return false;
    const drawn = new Set([...stones.map(h => `R${hexKey(h)}`), ...carrier.map(h => `C${hexKey(h)}`)]);
    for (const transform of position.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES) {
        const s = wantedStones.map(transform), c = wantedCarrier.map(transform);
        for (const target of stones) {
            const dc = target.c - s[0].c, dr = position.edge ? 0 : target.r - s[0].r;
            if (position.edge && target.r !== s[0].r) continue;
            const moved = (h: Hex) => hexKey({ c: h.c + dc, r: h.r + dr });
            if (s.every(h => drawn.has(`R${moved(h)}`)) && c.every(h => drawn.has(`C${moved(h)}`))) return true;
        }
    }
    return false;
};
