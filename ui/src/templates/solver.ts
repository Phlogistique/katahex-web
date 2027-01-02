/*
 * An exact solver for the small regions the trainer quizzes on: a template's carrier, or a
 * puzzle's visible cells. Every cell outside the region counts as Blue's.
 *
 * Red wins when some goal alternative has all its terminals (stones, or the edge) in one red
 * group, and none of its clear cells Blue's. The search is a proof-number search (see `prove`),
 * made fast enough by things a Hex player also uses:
 *   - dead cells (whose non-blue neighbours all touch each other) are filled with Blue;
 *   - known templates prove a connection without reading it out: Red has won if the terminals
 *     are chained by template instances whose carriers do not overlap (the AND rule);
 *   - Blue's mustplay: wherever Red has a move that would make such a chain, Blue has to play
 *     on that move or inside the chain's carrier;
 *   - Red's mustplay, the same from Blue's side, with Blue's templates (see walls.ts).
 * The same chain finder tells the player when a line is over: Red is connected by templates
 * they already know.
 */

import { add, ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey, neighbours, placements } from './geometry.js';
import { Walls } from './walls.js';

export const EMPTY = 0;
export const RED = 1;
export const BLUE = 2;
export type Colour = typeof EMPTY | typeof RED | typeof BLUE;

export const opponent = (colour: Colour): Colour => colour === RED ? BLUE : RED;

/** The position after `colour` plays on the cell i. */
export const withStone = (s: Uint8Array, i: number, colour: Colour) => {
    const t = s.slice();
    t[i] = colour;
    return t;
};

export const emptyCells = (s: Uint8Array) => [...s.keys()].filter(i => s[i] === EMPTY);

/** A goal terminal: a cell index, or Red's edge. */
export const EDGE = -1;
/**
 * A goal's clear cell: Blue must not own it, but Red need not. A ladder goal uses them: Red's stone
 * in the arrowed cells is a ladder only while the arrowed cells below it are not Blue's.
 */
export const clear = (i: number) => -2 - i;

export type Goal = number[][];

/**
 * Selinger's ladder pattern L_k ("Theory of ladder escapes" on HexWiki), for a ladder stone on row
 * k: how many cells each column needs empty, from the 1st row up, from the stone's own column (the
 * cells below it) back. There is no ladder above the 5th row.
 */
export const L_K: Record<number, number[]> = { 2: [1], 3: [2, 1], 4: [3, 2, 1], 5: [4, 3, 3, 2, 1] };

/**
 * A ladder escape's ladder: its stone arrives on row `row`, Blue to move, with L_k empty. `step`
 * goes from the ladder stone to the one before it, `down` from a cell to the one below it in its
 * column (the cells where Blue blocks and below).
 */
export interface Ladder { row: number; step: Hex; down: Hex }

/**
 * A virtual connection, as a library entry: these stones connect to each other (and the edge).
 *   - A template.
 *   - A pivot: Blue moves first, and Red connects its stone A (`red`) to the edge, or plays the
 *     empty cell B (`pivot`) and connects B to the edge. A switchback's has a `ladder`, for which A
 *     is the ladder stone (see `switchbackLinks`).
 *   - A ladder escape: its stone (`red`) is the ladder stone, and `grounded` are red stones that
 *     must already touch the edge, through red stones.
 *   - A ladder creation template, as a link: for each of `ladders`, Red connects its stones to the
 *     edge if a ladder from the arrowed cell `stone` runs into an escape of its row (see
 *     `escapeLinks`).
 *   - `run`: the rule that a ladder runs along red stones (see `runLinks`), with no stones of its own.
 */
export type Pattern = {
    id: string;
    /** The stones it connects. */
    red: Hex[];
    /** Other red stones it needs, which it does not necessarily connect. */
    helpers?: Hex[];
    /** The empty cells the connection needs, stones excluded. */
    carrier: Hex[];
    edge: boolean;
    /** Placed like an edge template, at the same distance from the edge, without joining it. */
    nearEdge?: boolean;
} & ({ kind: 'template' } | { kind: 'pivot'; pivot: Hex; ladder?: Ladder } | { kind: 'escape'; ladder: Ladder; grounded: Hex[] }
    | { kind: 'creation'; ladders: (Ladder & { stone: Hex })[] } | { kind: 'run' });

export class Region {
    readonly index = new Map<string, number>();
    readonly nbrs: number[][];
    readonly onEdge: boolean[];
    /** The edge's node in the connectivity graphs: one past the last cell. */
    readonly edgeNode: number;
    /** Neighbours in the connectivity graph, the edge's node included. */
    readonly graph: number[][];
    /**
     * Two adjacent cells x and y, and the two cells p and q next to both: if p and q are Blue's,
     * Red can never hold both x and y. A cell outside the region, -1 here, is Blue's already.
     */
    readonly gaps: { p: number; q: number; x: number; y: number }[] = [];
    /** By cell: connected outside the region to another cell. */
    readonly joined: boolean[];

    /** A cell of the row `topRow`, if any: Red's other edge, as red stones in `joined`. */
    readonly top?: number;

    /**
     * `joined`: groups of cells connected outside the region, such as the stones marked ↑.
     * `topRow`: on a whole board, the row of red stones above it that stands for Red's top edge.
     * Edge patterns are also placed upside down against it.
     */
    constructor(readonly hexes: Hex[], hasEdge: boolean, joined: Hex[][] = [], readonly topRow?: number) {
        hexes.forEach((h, i) => this.index.set(hexKey(h), i));
        this.nbrs = hexes.map(h => neighbours(h).map(n => this.at(n)).filter((i): i is number => i !== undefined));
        this.onEdge = hexes.map(h => hasEdge && h.r === 1);
        this.edgeNode = hexes.length;
        if (topRow !== undefined) this.top = hexes.findIndex(h => h.r === topRow);
        const groups = joined.map(group => group.map(h => this.at(h)!));
        const others = (i: number) => groups.filter(group => group.includes(i)).flat().filter(j => j !== i);
        this.joined = hexes.map((_, i) => others(i).length > 0);
        this.graph = [
            ...this.nbrs.map((list, i) => [...list, ...others(i), ...this.onEdge[i] ? [this.edgeNode] : []]),
            hexes.map((_, i) => i).filter(i => this.onEdge[i]),
        ];
        const onBoard = (h: Hex) => !hasEdge || h.r >= 1;
        hexes.forEach((hx, x) => {
            for (const y of this.nbrs[x]) {
                if (y < x) continue;
                const around = neighbours(hexes[y]).map(hexKey);
                const common = neighbours(hx).filter(h => around.includes(hexKey(h)));
                if (!common.every(onBoard)) continue;
                const [p, q] = common.map(h => this.at(h) ?? -1);
                this.gaps.push({ p, q, x, y });
            }
        });
    }

    /** Same cells, the region this one is made from. */
    base?: Region;

    /** This region with more nodes joined: each list of cells, the edge's node included, as one group. */
    joining(groups: number[][]): Region {
        const graph = this.graph.map(list => [...list]);
        for (const [first, ...others] of groups) for (const other of others) {
            graph[first].push(other);
            graph[other].push(first);
        }
        return Object.assign(Object.create(this) as Region, { graph, base: this.base ?? this });
    }

    at(h: Hex): number | undefined {
        return this.index.get(hexKey(h));
    }

    get size() {
        return this.hexes.length;
    }
}

/** A pattern placed on a region. */
export type Instance = {
    pattern: string;
    red: number[];
    /** Red stones it needs and does not connect, and the empty cells it needs. */
    carrier: number[];
    helpers: number[];
    edge: boolean;
    /** Placed upside down: its edge is the region's top row. */
    top?: boolean;
} & ({ kind: 'template'; bottom: number[] } | { kind: 'pivot'; pivot: number; ladder?: Ladder } | { kind: 'escape'; ladder: Ladder; grounded: number[] }
    | { kind: 'creation'; ladders: (Ladder & { stone: number })[] });

/** A half turn, which takes an edge pattern to the top edge. */
const halfTurn = (h: Hex): Hex => ({ c: -h.c, r: -h.r });

/**
 * Every placement of the patterns. An edge template is placed anywhere, turned any way: any red
 * group that touches or holds each cell of its `bottom`, its cells on the 1st row, plays the edge
 * (see `Solver.fits`).
 */
export const placePatterns = (region: Region, patterns: Pattern[]): Instance[] => {
    const seen = new Set<string>();
    const result: Instance[] = [];
    const hasEdge = region.onEdge.some(Boolean);
    for (const pattern of patterns) {
        if (pattern.kind === 'run') continue;
        const anchored = pattern.edge ? pattern.kind !== 'template' : pattern.nearEdge;
        if (pattern.edge && anchored && !hasEdge) continue;
        const bottom = pattern.edge ? [...pattern.red, ...pattern.helpers ?? [], ...pattern.carrier].filter(h => h.r === 1) : [];
        const flips = anchored && region.topRow !== undefined ? [false, true] : [false];
        for (const top of flips) {
            const symmetries = (anchored ? EDGE_SYMMETRIES : ALL_SYMMETRIES).map(s => top ? (h: Hex) => halfTurn(s(h)) : s);
            for (const move of placements(pattern.red[0], region.hexes, symmetries, anchored ? (top ? region.topRow : 0) : undefined)) {
                const place = (list: Hex[]) => list.map(h => region.at(move(h)));
                const [redCells, carrierCells, helperCells] = [place(pattern.red), place(pattern.carrier), place(pattern.helpers ?? [])];
                if ([...redCells, ...carrierCells, ...helperCells].includes(undefined)) continue;
                const shape = {
                    pattern: pattern.id,
                    red: redCells as number[],
                    carrier: carrierCells as number[],
                    helpers: helperCells as number[],
                    edge: pattern.edge,
                    ...top && pattern.edge ? { top } : {},
                };
                let instance: Instance;
                if (pattern.kind === 'template') instance = { ...shape, kind: 'template', bottom: place(bottom) as number[] };
                else {
                    const origin = move({ c: 0, r: 0 });
                    const vector = (v: Hex) => ({ c: move(v).c - origin.c, r: move(v).r - origin.r });
                    const turned = (ladder: Ladder) => ({ ...ladder, step: vector(ladder.step), down: vector(ladder.down) });
                    if (pattern.kind === 'pivot') {
                        instance = { ...shape, kind: 'pivot', pivot: region.at(move(pattern.pivot))!, ...pattern.ladder && { ladder: turned(pattern.ladder) } };
                    } else if (pattern.kind === 'creation') {
                        const ladders = pattern.ladders.map(ladder => ({ ...turned(ladder), stone: region.at(move(ladder.stone))! }));
                        instance = { ...shape, kind: 'creation', ladders };
                    } else {
                        const grounded = place(pattern.grounded);
                        if (grounded.includes(undefined)) continue;
                        instance = { ...shape, kind: 'escape', ladder: turned(pattern.ladder), grounded: grounded as number[] };
                    }
                }
                const id = `${pattern.id}|${top}|${[...instance.red].sort()}|${[...instance.carrier].sort()}|${instance.kind === 'template' ? [...instance.bottom].sort() : ''}`;
                if (seen.has(id)) continue;
                seen.add(id);
                result.push(instance);
            }
        }
    }
    return result;
};

/** Labels Red's groups: `group[i]` for a red cell, the edge's node joining the groups it touches. */
export const redGroups = (region: Region, state: Uint8Array): Int32Array => {
    const n = region.size;
    const group = new Int32Array(n + 1).fill(-1);
    const stack: number[] = [];
    const flood = (start: number, id: number) => {
        group[start] = id;
        stack.push(start);
        while (stack.length) {
            const cell = stack.pop()!;
            for (const other of region.graph[cell]) {
                if (group[other] === -1 && (other === n || state[other] === RED)) {
                    group[other] = id;
                    stack.push(other);
                }
            }
        }
    };
    flood(n, n);
    for (let i = 0; i < n; i++) if (state[i] === RED && group[i] === -1) flood(i, i);
    return group;
};

/**
 * The nodes of the connectivity graph reached from `from` through the edge's node and the cells
 * where `pass` holds, along no edge that `blocked` holds.
 */
const reach = (region: Region, from: number, pass: (i: number) => boolean, blocked?: (a: number, b: number) => boolean) => {
    const seen = new Uint8Array(region.size + 1);
    const stack = [from];
    seen[from] = 1;
    while (stack.length) {
        const cell = stack.pop()!;
        for (const other of region.graph[cell]) {
            if (seen[other] || (other !== region.edgeNode && !pass(other)) || blocked?.(cell, other)) continue;
            seen[other] = 1;
            stack.push(other);
        }
    }
    return seen;
};

const terminalNode = (region: Region, terminal: number) => terminal === EDGE ? region.edgeNode : terminal;

/** A red stone of each group that holds none of the goal terminals `ends`, in the order of the cells. */
export const middleStones = (region: Region, state: Uint8Array, ends: number[]): number[] => {
    const group = redGroups(region, state);
    const endGroups = new Set(ends.filter(t => t >= EDGE).map(t => group[terminalNode(region, t)]));
    const middles = new Map<number, number>();
    state.forEach((c, i) => c === RED && !endGroups.has(group[i]) && !middles.has(group[i]) && middles.set(group[i], i));
    return [...middles.values()];
};

/** A goal alternative: the nodes to join in one red group, and the cells that must not be Blue's. */
interface Alternative { nodes: number[]; clear: number[] }
const alternativeOf = (region: Region, terminals: number[]): Alternative => ({
    nodes: terminals.filter(t => t >= EDGE).map(t => terminalNode(region, t)),
    clear: terminals.filter(t => t < EDGE).map(t => -2 - t),
});

/** A link between Red's groups: the empty cells it needs, and the groups it joins. */
interface Link {
    groups: number[];
    carrier: number[];
    pattern: string;
    /** An OR link's threats, each a move and the cells it needs, with no cell common to all. */
    threats?: number[][];
    /** A ladder link's creation template, if the ladder starts from one. */
    creation?: string;
    /** That template's empty cells: part of `carrier`. */
    creationCarrier?: number[];
    /** The templates an OR link's threats or a pivot's stone B join through. */
    parts?: string[];
}

/** A red group, or the edge, as the edge of a template: its names in the links, and the cells it holds or touches. */
interface Floor { groups: number[]; cells: Int32Array }

/** A placed template whose stones are red and whose carrier has no blue cell. */
interface Fit {
    instance: Instance;
    bottom: Int32Array | null;
    /** The carrier's empty cells. */
    carrier: number[];
    /** Its stones' groups and, for an edge template, each floor that touches or holds its whole bottom. */
    groups: number[];
    /** Whether it joins those groups: an edge template needs a floor. */
    holds: boolean;
}

/** What a stone would join: see `Solver.attachments`. */
interface Attachment { groups: number[]; carrier: number[]; helper: boolean; pattern?: string }

/** A position as the chain finder reads it, the sets of cells as bitsets. */
interface Board { state: Uint8Array; group: Int32Array; red: Int32Array; blue: Int32Array; floors: Floor[]; fits: Fit[] }

/** The groups of `stones`, `but` one, and of the floors that hold or touch every cell of `bottom`; null if `bottom` needs a floor and has none. */
const joinedBy = (group: Int32Array, stones: number[], bottom: Int32Array | null, floors: Floor[], but = -1): number[] | null => {
    const groups: number[] = [];
    let holds = !bottom;
    if (bottom) for (const floor of floors) {
        if (!within(bottom, floor.cells)) continue;
        holds = true;
        for (const g of floor.groups) if (!groups.includes(g)) groups.push(g);
    }
    for (const i of stones) if (i !== but && !groups.includes(group[i])) groups.push(group[i]);
    return holds ? groups : null;
};

const mark = (set: Int32Array, i: number) => { set[i >> 5] |= 1 << (i & 31); };
const within = (cells: Int32Array, set: Int32Array) => {
    for (let w = 0; w < cells.length; w++) if (cells[w] & ~set[w]) return false;
    return true;
};
const merge = (set: Int32Array, other: Int32Array) => {
    for (let w = 0; w < set.length; w++) set[w] |= other[w];
    return set;
};

export interface Chain {
    carrier: number[];
    links: { pattern: string; carrier: number[]; groups: number[]; threats?: number[][]; creation?: string; creationCarrier?: number[]; parts?: string[] }[];
}

/** The link `ladder`: the empty cells Red's ladder still needs. */
const ladderLinks = (open: number[]) => open.length ? [{ pattern: 'ladder', carrier: open, groups: [] }] : [];

/**
 * Links between any two groups that share two empty cells, in the order their pairs first share
 * one. `touching(i, out)` pushes into `out` the groups next to cell i, if i can carry a link.
 * `count` and `cells`, of `size`² and 2·`size`² entries for group ids below `size`, are scratch
 * space, left zeroed.
 */
export const doubleLinks = (cellCount: number, size: number, count: Int32Array, cells: Int32Array,
    touching: (i: number, out: number[]) => void): { groups: number[]; carrier: number[] }[] => {
    const order: number[] = [];
    const ids: number[] = [];
    for (let i = 0; i < cellCount; i++) {
        ids.length = 0;
        touching(i, ids);
        ids.sort((a, b) => a - b);
        for (let a = 0; a < ids.length; a++) {
            if (ids[a] === ids[a - 1]) continue;
            for (let b = a + 1; b < ids.length; b++) {
                if (ids[b] === ids[b - 1]) continue;
                const pair = ids[a] * size + ids[b];
                const seen = count[pair]++;
                if (seen === 0) order.push(pair);
                if (seen < 2) cells[2 * pair + seen] = i;
            }
        }
    }
    const result = [];
    for (const pair of order) {
        if (count[pair] >= 2) result.push({ groups: [Math.floor(pair / size), pair % size], carrier: [cells[2 * pair], cells[2 * pair + 1]] });
        count[pair] = 0;
    }
    return result;
};

/**
 * The fewest links, with carriers that do not overlap, that take the groups reached from
 * `starts` (ids below `size`) to where `done` holds, at most `maxLinks`; null if none.
 */
export const linkPath = <L extends { groups: number[]; carrier: number[] }>(links: L[], size: number,
    maxLinks: number, starts: number[], done: (reached: Uint8Array) => boolean): L[] | null => {
    const reached = new Uint8Array(size), used = new Uint8Array(size);
    const path: L[] = [];
    // Whether the links whose carriers avoid the used cells could still get there, overlapping.
    const reachable = () => {
        const more = reached.slice();
        for (let grew = true; grew && !done(more);) {
            grew = false;
            for (const link of links) {
                if (!link.groups.some(g => more[g]) || link.groups.every(g => more[g]) || link.carrier.some(i => used[i])) continue;
                for (const g of link.groups) more[g] = 1;
                grew = true;
            }
        }
        return done(more);
    };
    const search = (depth: number): boolean => {
        if (done(reached)) return true;
        if (depth === 0 || !reachable()) return false;
        for (const link of links) {
            let some = false, all = true;
            for (const g of link.groups) if (reached[g]) some = true; else all = false;
            if (!some || all || link.carrier.some(i => used[i])) continue;
            const added = link.groups.filter(g => !reached[g]);
            for (const i of link.carrier) used[i] = 1;
            for (const g of added) reached[g] = 1;
            path.push(link);
            if (search(depth - 1)) return true;
            path.pop();
            for (const i of link.carrier) used[i] = 0;
            for (const g of added) reached[g] = 0;
        }
        return false;
    };
    for (const g of starts) reached[g] = 1;
    for (let depth = 0; depth <= maxLinks; depth++) if (search(depth)) return path;
    return null;
};

export class OutOfBudget extends Error {}

/** The winner's move by position, a position named by the cells changed since the start ("3B 7R"). */
export type Proof = Record<string, number>;

export const diffKey = (start: Uint8Array, s: Uint8Array) => [...s.keys()].filter(i => s[i] !== start[i])
    .map(i => `${i}${s[i] === RED ? 'R' : 'B'}`).join(' ');

const INFINITY = 1e9;
/** The most cells `checkProof` reads out with a plain minimax. */
const PLAIN_CELLS = 12;
/** Entries a chain cache keeps before it starts over: a Map holds at most 2^24. */
const CACHE_SIZE = 1 << 22;

/** Stores a value in a memo that starts over once full, as a Map holds at most 2^24 entries, and returns it. */
const remember = <T,>(memo: Map<string, T>, key: string, value: T) => {
    if (memo.size >= CACHE_SIZE) memo.clear();
    memo.set(key, value);
    return value;
};

/** A short string naming a position: two bits per cell, seven cells per character. */
function keyOf(s: Uint8Array): string {
    let key = '';
    for (let i = 0; i < s.length; i += 7) {
        let code = 0;
        for (let j = i; j < i + 7 && j < s.length; j++) code = code << 2 | s[j];
        key += String.fromCharCode(code);
    }
    return key;
}

interface Entry {
    proof: number;
    disproof: number;
    /** The moves worth trying, until the position is settled. */
    moves?: number[];
}

/** A library placed on a region, indexed for the chain finder. Solvers on the same region and library share it. */
const placeLibrary = (region: Region, patterns: Pattern[]) => {
    const placed = placePatterns(region, patterns);
    const instances = placed.filter(i => i.kind === 'template');
    /** The instances' indices by their first stone, so that only those on red cells are looked at. */
    const byStone: number[][] = region.hexes.map(() => []);
    instances.forEach((instance, k) => byStone[instance.red[0]].push(k));
    /** By each stone or helper of an instance: the instances' indices, by another of their stones (or the same). */
    const byCell = region.hexes.map(() => new Map<number, number[]>());
    instances.forEach((instance, k) => {
        const stones = [...new Set([...instance.red, ...instance.helpers])];
        for (const i of stones) {
            const other = stones.find(j => j !== i) ?? i;
            if (!byCell[i].has(other)) byCell[i].set(other, []);
            byCell[i].get(other)!.push(k);
        }
    });
    /** Ladder creation templates, by the cell each of their ladders starts from. */
    const creations: { instance: Instance; ladder: Ladder & { stone: number } }[][] = region.hexes.map(() => []);
    for (const instance of placed) if (instance.kind === 'creation') for (const ladder of instance.ladders) creations[ladder.stone].push({ instance, ladder });
    /** Bitsets of `words` words per instance: the stones it needs, its carrier, and its bottom. */
    const words = (region.size >> 5) + 1;
    const masks = new Int32Array(instances.length * 3 * words);
    instances.forEach((instance, k) => [[...instance.red, ...instance.helpers], instance.carrier, instance.bottom].forEach((cells, part) => {
        for (const i of cells) mark(masks.subarray((3 * k + part) * words), i);
    }));
    return {
        instances,
        templates: new Set(instances.map(instance => instance.pattern)),
        pivots: placed.filter(i => i.kind === 'pivot'),
        escapes: placed.filter(i => i.kind === 'escape'),
        creations,
        run: patterns.find(p => p.kind === 'run')?.id,
        byStone,
        byCell: byCell.map(map => [...map].map(([other, ks]) => ({ other, ks }))),
        words,
        masks,
        bottoms: instances.map((_, k) => masks.subarray((3 * k + 2) * words, 3 * (k + 1) * words)),
    };
};
const placedLibraries = new WeakMap<Region, WeakMap<Pattern[], ReturnType<typeof placeLibrary>>>();

export class Solver {
    readonly library: ReturnType<typeof placeLibrary>;
    /** For the double links: by pair of groups, how many empty cells they share, and the first two. */
    private readonly pairCount: Int32Array;
    private readonly pairCells: Int32Array;
    private table = new Map<string, Entry>();
    private chains = new Map<string, Chain | null>();
    private blueChains = new Map<string, number[] | null>();
    /** Positions searched, for measuring. */
    nodes = 0;
    /** Positions the current call may still search before it gives up with OutOfBudget. */
    private budget = Infinity;

    constructor(
        readonly region: Region,
        readonly goal: Goal,
        private readonly patterns: Pattern[],
        /**
         * Whether to join two groups that two Red moves would each join, through cells that do not
         * overlap (the OR rule), two common empty neighbours being the simplest case.
         */
        readonly orRule = true,
        /** Whether red groups can play the edge of a template, and not only the edge itself. */
        private readonly inland = true,
    ) {
        this.alternatives = goal.map(terminals => alternativeOf(region, terminals));
        const cells = region.base ?? region;
        if (!placedLibraries.has(cells)) placedLibraries.set(cells, new WeakMap());
        const libraries = placedLibraries.get(cells)!;
        if (!libraries.has(patterns)) libraries.set(patterns, placeLibrary(cells, patterns));
        this.library = libraries.get(patterns)!;
        const pairs = (region.size + 1) ** 2;
        this.pairCount = new Int32Array(pairs);
        this.pairCells = new Int32Array(2 * pairs);
        const bits = () => new Int32Array(this.library.words);
        this.scratch = { mine: bits(), far: bits(), near: bits() };
    }

    /** Bitsets that `attachments` fills anew on each call. */
    private readonly scratch: { mine: Int32Array; far: Int32Array; near: Int32Array };

    private walls?: Walls[];
    /**
     * Blue's templates, for a goal that joins stones to the edge: cutting any one stone off the
     * edge is enough, unless it is joined to another outside the region. Built on first use: this
     * is slow, and many solvers never search.
     */
    private buildWalls(): Walls[] {
        const { region, goal } = this;
        const [alternative] = goal;
        // Blue's templates assume that Red's groups join on the board.
        if (region.base || goal.length !== 1 || !alternative.includes(EDGE) || !region.onEdge.some(Boolean) || region.top !== undefined) return [];
        const blue = this.patterns.filter(p => p.kind === 'template' && !p.helpers?.length);
        return alternative.filter(t => t !== EDGE && !region.joined[t]).map(t => new Walls(region, region.hexes[t], blue));
    }

    private readonly alternatives: Alternative[];

    /**
     * Connections the player has proven, shared by the solvers of one card: placed like templates
     * again whenever the list changes.
     */
    lemmas: Pattern[] = [];
    private lemmasPlaced: Pattern[] = [];
    private lemmaLibrary?: ReturnType<typeof placeLibrary>;

    /**
     * If set, the patterns the chain finder may use, a ladder link's creation template included,
     * and an order it tries them in.
     */
    private allowed?: (pattern: string) => boolean;
    private order?: (pattern: string) => number;

    restrict(allowed?: (pattern: string) => boolean, order?: (pattern: string) => number) {
        this.allowed = allowed;
        this.order = order;
        this.chains.clear();
        this.moveLinks.key = '';
    }

    allows(pattern: string) {
        return !this.allowed || this.allowed(pattern);
    }

    private placeLemmas() {
        if (this.lemmasPlaced.length === this.lemmas.length && this.lemmas.every((p, i) => p === this.lemmasPlaced[i])) return;
        this.lemmasPlaced = [...this.lemmas];
        this.lemmaLibrary = placeLibrary(this.region, this.lemmasPlaced);
        this.chains.clear();
        this.moveLinks.key = '';
    }

    /** A wall of Blue templates that cuts some stone off: its carrier, or null. */
    blueChain(s: Uint8Array): number[] | null {
        const key = keyOf(s);
        let result = this.blueChains.get(key);
        if (result === undefined) {
            result = null;
            for (const wall of this.walls ??= this.buildWalls()) {
                result = wall.chain(s);
                if (result) break;
            }
            if (this.blueChains.size >= CACHE_SIZE) this.blueChains.clear();
            this.blueChains.set(key, result);
        }
        return result;
    }

    connected(state: Uint8Array): boolean {
        return this.reached(state).length > 0;
    }

    /** The alternatives Red has reached. */
    private reached(state: Uint8Array): Alternative[] {
        const group = redGroups(this.region, state);
        return this.alternatives.filter(({ nodes, clear }) => {
            const ids = nodes.map(node => group[node]);
            return ids[0] !== -1 && ids.every(id => id === ids[0]) && clear.every(i => state[i] !== BLUE);
        });
    }

    /**
     * How Red is connected: by stones, the chain's only link then being the empty clear cells of
     * what it reached, where Blue still undoes it; or else by a chain (see `chain`). Null if not.
     */
    connection(state: Uint8Array, maxLinks = 4): Chain | null {
        const reached = this.reached(state);
        if (!reached.length) return this.chain(state, maxLinks);
        const open = [...new Set(reached.flatMap(({ clear }) => clear.filter(i => state[i] === EMPTY)))];
        return { carrier: open, links: ladderLinks(open) };
    }

    /** Whether Blue has separated every alternative's terminals, Red's paths also avoiding the graph's edges that `blocked` holds. */
    cut(state: Uint8Array, blocked?: (a: number, b: number) => boolean): boolean {
        return this.alternatives.every(({ nodes, clear }) => {
            if (clear.some(i => state[i] === BLUE) || nodes.some(node => node !== this.region.edgeNode && state[node] === BLUE)) return true;
            const seen = reach(this.region, nodes[0], i => state[i] !== BLUE, blocked);
            return nodes.some(node => !seen[node]);
        });
    }

    /** Fills with Blue every empty cell whose non-blue neighbours are all adjacent to each other. */
    fillDead(state: Uint8Array) {
        const n = this.region.size;
        const terminals = new Set(this.alternatives.flatMap(({ nodes, clear }) => [...nodes, ...clear]));
        const adjacent = (a: number, b: number) =>
            a === n ? this.region.onEdge[b] : b === n ? this.region.onEdge[a] : this.region.nbrs[a].includes(b);
        for (let changed = true; changed;) {
            changed = false;
            for (let i = 0; i < n; i++) {
                if (state[i] !== EMPTY || terminals.has(i)) continue;
                const live = this.region.nbrs[i].filter(j => state[j] !== BLUE);
                if (this.region.onEdge[i]) live.push(n);
                let clique = true;
                for (let a = 0; a < live.length && clique; a++) {
                    for (let b = a + 1; b < live.length && clique; b++) clique = adjacent(live[a], live[b]);
                }
                if (clique) {
                    state[i] = BLUE;
                    changed = true;
                }
            }
        }
    }

    /** The group an edge instance joins: the edge's node, or the top row's group. */
    private side(instance: Instance, group: Int32Array): number {
        return instance.top ? group[this.region.top!] : this.region.size;
    }

    /** `real`: Red's groups, where `group` sets a stone apart from those it touches. */
    private links(state: Uint8Array, group: Int32Array, real = group): Link[] {
        const links = this.allLinks(this.board(state, group, real));
        if (!this.allowed) return links;
        const usable = links.filter(link => this.allows(link.pattern) && (!link.creation || this.allows(link.creation)));
        const order = this.order;
        return order ? usable.sort((a, b) => order(a.pattern) - order(b.pattern)) : usable;
    }

    private board(state: Uint8Array, group: Int32Array, real = group): Board {
        const n = this.region.size;
        const { words } = this.library;
        const red = new Int32Array(words), blue = new Int32Array(words);
        const floors = new Map<number, Floor>([[n, { groups: [n], cells: new Int32Array(words) }]]);
        for (let i = 0; i < n; i++) {
            if (this.region.onEdge[i]) mark(floors.get(n)!.cells, i);
            if (state[i] === BLUE) mark(blue, i);
            if (state[i] !== RED) continue;
            mark(red, i);
            if (!floors.has(real[i])) floors.set(real[i], { groups: [], cells: new Int32Array(words) });
            const { groups, cells } = floors.get(real[i])!;
            if (!groups.includes(group[i])) groups.push(group[i]);
            if (!this.inland) continue;
            mark(cells, i);
            for (const j of this.region.nbrs[i]) mark(cells, j);
        }
        const board: Board = { state, group, red, blue, floors: [...floors.values()], fits: [] };
        board.fits = this.fits(board, this.library);
        return board;
    }

    /** The templates of a library that fit. Edge templates come last: a bridge is also an edge template II, and the chain finder takes the first link that does. */
    private fits({ state, group, red, blue, floors }: Board, { instances, byStone, words, masks, bottoms }: ReturnType<typeof placeLibrary>): Fit[] {
        const inner: Fit[] = [], edged: Fit[] = [];
        for (let cell = 0; cell < state.length; cell++) {
            if (state[cell] !== RED) continue;
            for (const k of byStone[cell]) {
                let missing = 0;
                for (let w = 0, o = 3 * words * k; w < words; w++) missing |= masks[o + w] & ~red[w] | masks[o + words + w] & blue[w];
                if (missing) continue;
                const instance = instances[k], bottom = instance.edge ? bottoms[k] : null;
                const groups = joinedBy(group, instance.red, bottom, floors);
                const carrier = instance.carrier.filter(i => state[i] === EMPTY);
                (bottom ? edged : inner).push({ instance, bottom, carrier, holds: !!groups, groups: groups ?? joinedBy(group, instance.red, null, [])! });
            }
        }
        return [...inner, ...edged];
    }

    /** The library's templates that join two groups or more. */
    joining(state: Uint8Array): Fit[] {
        return this.board(state, redGroups(this.region, state)).fits.filter(fit => fit.holds && fit.groups.length > 1);
    }

    /** What the chain finder joins groups with, lemmas included, but ladders turned back. */
    joiningLinks(state: Uint8Array): Link[] {
        this.placeLemmas();
        return this.plainLinks(this.board(state, redGroups(this.region, state)));
    }

    private allLinks(board: Board): Link[] {
        const links = this.plainLinks(board);
        return [...links, ...this.switchbackLinks(board, links)];
    }

    /** The links but those of a ladder turned back. */
    private plainLinks(board: Board): Link[] {
        const { state, group } = board;
        const n = this.region.size;
        const fits = this.lemmaLibrary ? [...board.fits, ...this.fits(board, this.lemmaLibrary)] : board.fits;
        const result: Link[] = fits.filter(fit => fit.holds && fit.groups.length > 1)
            .map(({ instance, groups, carrier }) => ({ groups, carrier, pattern: instance.pattern }));
        result.push(...this.pivotLinks(board), ...this.escapeLinks(state, group), ...this.runLinks(board));
        if (!this.orRule) return result;
        const doubles = doubleLinks(n, n + 1, this.pairCount, this.pairCells, (i, touching) => {
            // Two groups that share two empty neighbours are connected, whatever their shape.
            if (state[i] !== EMPTY) return;
            for (const j of this.region.nbrs[i]) if (state[j] === RED) touching.push(group[j]);
            if (this.region.onEdge[i]) touching.push(n);
        });
        result.push(...doubles.map(link => ({ ...link, pattern: 'double' })));
        const joined = new Set(doubles.map(({ groups: [a, b] }) => a * (n + 1) + b));
        return [...result, ...this.orLinks(board, joined)];
    }

    /**
     * The OR rule. A threat joins two groups if a Red stone on one empty cell would join them, by
     * touching them or through templates whose carriers do not overlap: its cells are that cell and
     * those carriers. Threats between the same two groups whose cells have none in common all
     * together join the groups: wherever Blue plays, Red plays one of the threats Blue missed.
     * `joined`: the pairs of groups to leave out, a < b as a * (n + 1) + b, n being the region's size.
     */
    private orLinks(board: Board, joined: Set<number>): Link[] {
        const n = this.region.size;
        const threats = new Map<number, number[][]>();
        const partsOf = new Map<number[], (string | undefined)[]>();
        const threat = (a: number, b: number, m: number, one: Attachment, other?: Attachment) => {
            if (a === b) return;
            const key = Math.min(a, b) * (n + 1) + Math.max(a, b);
            if (joined.has(key)) return;
            const cells = other ? [m, ...one.carrier, ...other.carrier] : [m, ...one.carrier];
            if (!threats.has(key)) threats.set(key, []);
            threats.get(key)!.push(cells);
            partsOf.set(cells, [one.pattern, other?.pattern]);
        };
        for (let m = 0; m < n; m++) {
            if (board.state[m] !== EMPTY) continue;
            const attached: Attachment[] = [];
            for (const one of this.attachments(m, board)) {
                if (!one.helper) attached.push(one);
                // A stone on m as a helper joins the template's stones to each other.
                else for (const a of one.groups) for (const b of one.groups) if (a < b) threat(a, b, m, one);
            }
            attached.forEach((one, i) => {
                for (const a of one.groups) for (const b of one.groups) if (a < b) threat(a, b, m, one);
                for (const other of attached.slice(i + 1)) {
                    if (one.carrier.some(c => other.carrier.includes(c))) continue;
                    for (const a of one.groups) for (const b of other.groups) threat(a, b, m, one, other);
                }
            });
        }
        const result: Link[] = [];
        for (const [key, list] of threats) {
            if (list.length < 2) continue;
            // Threats taken smallest first while they leave fewer cells common to all of them.
            const sorted = list.sort((x, y) => x.length - y.length);
            for (const first of sorted) {
                let common = first;
                const chosen = [first];
                for (const other of sorted) {
                    const fewer = common.filter(c => other.includes(c));
                    if (fewer.length === common.length) continue;
                    common = fewer;
                    chosen.push(other);
                    if (!common.length) break;
                }
                if (!common.length) {
                    const parts = [...new Set(chosen.flatMap(cells => partsOf.get(cells)!).filter(part => part !== undefined))];
                    result.push({ groups: [Math.floor(key / (n + 1)), key % (n + 1)], carrier: [...new Set(chosen.flat())], pattern: 'or', threats: chosen, parts });
                    break;
                }
            }
        }
        return result;
    }

    /**
     * What a Red stone on the empty cell m would join, by touching groups (and the edge) or
     * through one template, each with the empty cells it needs besides m. The stone may be one of
     * the template's, or its floor, alone or with the groups it touches. `helper`: m is a helper
     * stone of the template, so it joins the template's stones to each other, not to m.
     */
    private attachments(m: number, { state, group, red, blue, floors, fits }: Board) {
        const n = this.region.size;
        const { words, masks, instances, bottoms } = this.library;
        // The stone with the groups it touches, as a floor, and the other floors.
        const { mine: cells, far, near } = this.scratch;
        cells.fill(0);
        far.fill(0);
        const mine: Floor = { groups: [], cells }, others: Floor[] = [];
        for (const j of this.region.graph[m]) if ((j === n || state[j] === RED) && !mine.groups.includes(group[j])) mine.groups.push(group[j]);
        for (const floor of floors) {
            const touched = floor.groups.some(g => mine.groups.includes(g));
            merge(touched ? cells : far, floor.cells);
            if (!touched) others.push(floor);
        }
        if (this.inland) for (const i of [m, ...this.region.nbrs[m]]) mark(cells, i);
        near.set(far);
        merge(near, cells);
        const all = [mine, ...others];
        const result: Attachment[] = [{ groups: mine.groups, carrier: [], helper: false }];
        // Not if another joins as much through some of the same cells.
        const put = (instance: Instance, groups: number[], helper: boolean) => {
            if (this.allowed?.(instance.pattern) === false) return;
            if (result.some(one => (helper || !one.helper) && groups.every(g => one.groups.includes(g)) && one.carrier.every(i => instance.carrier.includes(i)))) return;
            result.push({ groups, carrier: instance.carrier.filter(i => state[i] === EMPTY), helper, pattern: instance.pattern });
        };
        for (const { other, ks } of this.library.byCell[m]) {
            if (other !== m && state[other] !== RED) continue;
            // A template whose one stone is m needs a floor that m does not touch.
            const reach = other === m ? far : near;
            search: for (const k of ks) {
                for (let w = 0, o = 3 * words * k; w < words; w++) {
                    if (masks[o + words + w] & blue[w] || masks[o + 2 * words + w] & ~reach[w]) continue search;
                    const missing = masks[o + w] & ~red[w];
                    if (w === m >> 5 ? missing & ~(1 << (m & 31)) : missing) continue search;
                }
                const instance = instances[k];
                const groups = joinedBy(group, instance.red, instance.edge ? bottoms[k] : null, other === m ? others : all, m);
                if (groups) put(instance, groups, !instance.red.includes(m));
            }
        }
        // The stone as the floor of a template that fits.
        for (const { instance, bottom, carrier, groups } of fits) if (bottom && within(bottom, cells) && !carrier.includes(m)) put(instance, groups, false);
        return result;
    }

    /**
     * A pivot joins its stone A's group to the edge if a Red stone on B would join that group too,
     * through cells outside the pivot's. Wherever Blue plays, Red either connects A, or plays B,
     * connects it to the edge, and B joins A's group.
     */
    private pivotLinks(board: Board): Link[] {
        const { state, group } = board;
        const result: Link[] = [];
        for (const pivot of this.library.pivots) {
            const b = pivot.pivot;
            const a = group[pivot.red[0]];
            const side = this.side(pivot, group);
            if (state[pivot.red[0]] !== RED || a === side || pivot.helpers.some(i => state[i] !== RED)) continue;
            if (pivot.carrier.some(i => state[i] === BLUE)) continue;
            const carrier = pivot.carrier.filter(i => state[i] === EMPTY);
            if (state[b] === RED) {
                if (group[b] === a) result.push({ groups: [a, side], carrier, pattern: pivot.pattern });
                continue;
            }
            const inside = new Set(carrier);
            const join = this.attachments(b, board)
                .find(one => !one.helper && one.groups.includes(a) && !one.carrier.some(i => inside.has(i)));
            if (join) result.push({ groups: [a, side], carrier: [...carrier, ...join.carrier], pattern: pivot.pattern, ...join.pattern ? { parts: [join.pattern] } : {} });
        }
        return result;
    }

    /**
     * A ladder joins its stone's group to the edge if the ladder runs, through empty cells, into
     * an escape: see ladders.ts for why. Each column the ladder crosses needs its cells on the
     * ladder's row and below, and the ladder stone needs L_k.
     *
     * The ladder may also start from the arrowed cell of a ladder creation template T whose
     * ladder is pass-robust (see `robustSetupOf` in engine.ts): T + n + P then joins T's stones to
     * the edge. Red plays T's strategy and treats a Blue move outside T as a pass: with no pass, T
     * ends in a ladder with the columns and the escape intact, which the escape connects; after
     * one, T ends connected. T's cells may meet the escape and the columns only on the ladder's.
     */
    private escapeLinks(state: Uint8Array, group: Int32Array): Link[] {
        const result: Link[] = [];
        for (const escape of this.library.escapes) {
            if (state[escape.red[0]] === BLUE || escape.carrier.some(i => state[i] === BLUE)) continue;
            const { row, step, down } = escape.ladder;
            const side = this.side(escape, group);
            if (escape.helpers.some(i => state[i] !== RED) || escape.grounded.some(i => group[i] !== side)) continue;
            const anchor = this.region.hexes[escape.red[0]];
            // The cells of the column m columns before the escape's ladder stone, from `from` cells under the ladder's row down.
            const column = (m: number, from: number) => {
                const cells: number[] = [];
                for (let k = from; k < row; k++) cells.push(this.region.at(add(add(anchor, m, step), k, down)) ?? -1);
                return cells;
            };
            const cells = [escape.red[0], ...escape.carrier];
            for (let m = 0; ; m++) {
                const [stone] = column(m, 0);
                if (stone === -1 || state[stone] === BLUE) break;
                for (const { instance, ladder } of this.library.creations[stone]) {
                    if (ladder.row !== row || ladder.step.c !== step.c || ladder.step.r !== step.r || !instance.top !== !escape.top) continue;
                    if ([...instance.red, ...instance.helpers].some(i => state[i] !== RED)) continue;
                    const ladderCells = [...column(m, 0), ...L_K[row].flatMap((count, b) => column(m + b, row - count))];
                    if ([...instance.red, ...instance.helpers, ...instance.carrier].some(i => !ladderCells.includes(i) && cells.includes(i))) continue;
                    const all = [...cells, ...ladderCells, ...instance.carrier];
                    const groups = new Set([...instance.red.map(i => group[i]), side]);
                    if (groups.size > 1 && all.every(i => i !== -1 && state[i] !== BLUE)) {
                        const empty = (cells: number[]) => cells.filter(i => state[i] === EMPTY);
                        result.push({
                            groups: [...groups], carrier: [...new Set(empty(all))], pattern: escape.pattern,
                            creation: instance.pattern, creationCarrier: empty(instance.carrier),
                        });
                    }
                }
                if (state[stone] === EMPTY) {
                    cells.push(...column(m, 0));
                    continue;
                }
                L_K[row].forEach((count, b) => cells.push(...column(m + b, row - count)));
                if (group[stone] !== side && cells.every(i => i !== -1 && state[i] !== BLUE)) {
                    result.push({ groups: [group[stone], side], carrier: [...new Set(cells.filter(i => state[i] === EMPTY))], pattern: escape.pattern });
                }
                break;
            }
        }
        return result;
    }

    /**
     * A ladder on row k that runs, through empty cells, into a switchback: Red connects its stone L
     * to the edge, or plays B, two rows above L, and connects B to the edge, without the two cells
     * between L and B (`gap`). Blue chooses which, so a group is joined to the edge only if links
     * join it to L, and others would join it to B as well, all through cells apart. See ladders.ts
     * for why the distance does not matter.
     */
    private switchbackLinks({ state, group }: Board, links: Link[]): Link[] {
        const result: Link[] = [];
        const n = this.region.size;
        for (const pivot of this.library.pivots) {
            if (!pivot.ladder || pivot.helpers.some(i => state[i] !== RED) || pivot.carrier.some(i => state[i] === BLUE)) continue;
            const { row, step, down } = pivot.ladder;
            const anchor = this.region.hexes[pivot.red[0]];
            // The cell on row r, m columns before the switchback's own ladder stone.
            const cell = (m: number, r: number) => this.region.at(add(add(anchor, m, step), row - r, down)) ?? -1;
            const column = (m: number, height: number) => Array.from({ length: height }, (_, r) => cell(m, r + 1));
            const cells = [...pivot.carrier];
            let m = 0;
            for (; state[cell(m, row)] === EMPTY; m++) cells.push(...column(m, row + 2));
            const stone = cell(m, row), edge = this.side(pivot, group);
            if (state[stone] !== RED || group[stone] === edge) continue;
            const gap = [cell(m - 1, row + 1), cell(m - 1, row + 2)], b = cell(m - 2, row + 2);
            const needed = [...cells, ...L_K[row].flatMap((count, k) => column(m + k, count))].filter(i => !gap.includes(i));
            if (needed.some(i => i === -1 || state[i] === BLUE)) continue;
            const turn = new Set(needed.filter(i => state[i] === EMPTY));
            const apart = links.filter(link => this.allows(link.pattern) && !link.groups.includes(edge) && !link.carrier.some(i => turn.has(i)));
            for (const other of new Set([group[stone], ...apart.flatMap(link => link.groups)])) {
                const path = linkPath(apart, n + 1, 4, [group[stone]], reached => !!reached[other]);
                if (!path) continue;
                const groups = new Set([group[stone], ...path.flatMap(link => link.groups)]);
                const used = [...turn, ...path.flatMap(link => link.carrier)];
                // With B red, `groups` as one, and the other cells used Blue's.
                const turned = state.slice();
                for (const i of used) turned[i] = BLUE;
                turned[b] = RED;
                const joined = redGroups(this.region, turned).map((_, i, all) => i < n && groups.has(group[i]) ? group[stone] : all[i]);
                const back = linkPath(this.plainLinks(this.board(turned, joined)).filter(link => this.allows(link.pattern)), n + 1, 4, [joined[b]], reached => !!reached[group[stone]]);
                if (back) result.push({ groups: [...groups, edge], carrier: [...new Set([...used, ...back.flatMap(link => link.carrier)])], pattern: pivot.pattern });
            }
        }
        return result;
    }

    /**
     * 2nd row ladders along a floor, a red group (`escapeLinks` has those along the edge). The
     * ladder stone P and the floor both touch the empty cell x, where Blue must play. Red then plays
     * a cell next to P that touches the floor through another empty cell, and so on, until it
     * touches the floor, or a red stone that the floor already joins. If Blue plays anywhere else,
     * Red joins the floor at x.
     *
     * The floor may go on along any red group a bridge away from it, and the ladder stone may step
     * or jump by a bridge to follow.
     */
    private runLinks(board: Board): Link[] {
        const { state, group, floors } = board;
        const { nbrs } = this.region;
        const pattern = this.library.run;
        if (pattern === undefined) return [];
        const result: Link[] = [];
        const holds = (floor: Floor, i: number) => (floor.cells[i >> 5] >> (i & 31) & 1) !== 0;
        const touches = (i: number, floor: Floor) => nbrs[i].some(j => state[j] === RED && floor.groups.includes(group[j]));
        const empties = emptyCells(state);
        /** The floors that share two empty cells or more with a floor, and those cells. */
        const beside = new Map<Floor, { to: Floor; between: number[] }[]>();
        const besideOf = (floor: Floor) => {
            if (!beside.has(floor)) beside.set(floor, floors.map(to => ({ to, between: empties.filter(i => holds(floor, i) && holds(to, i)) })).filter(({ to, between }) => to !== floor && between.length > 1));
            return beside.get(floor)!;
        };
        /** Red to answer Blue at x with a cell next to `stone`. */
        interface Step { stone: number; x: number; floor: Floor; used: number[]; joined: Floor[] }
        // The first floor is the edge.
        for (const start of floors) for (const from of floors.slice(1)) {
            if (start.groups.some(g => from.groups.includes(g))) continue;
            const queue: Step[] = [];
            for (let stone = 0; stone < state.length; stone++) {
                if (state[stone] === RED && start.groups.includes(group[stone])) {
                    for (const x of nbrs[stone]) if (state[x] === EMPTY && holds(from, x)) queue.push({ stone, x, floor: from, used: [x], joined: [from] });
                }
            }
            const seen = new Set<string>();
            search: for (const { stone, x, floor, used, joined } of queue) {
                const free = (i: number) => state[i] === EMPTY && !used.includes(i);
                const near = nbrs[stone].filter(free);
                const groups = [...start.groups, ...joined.flatMap(f => f.groups)];
                for (const next of near) if (joined.some(f => touches(next, f))) {
                    result.push({ groups, carrier: [...used, next], pattern });
                    break search;
                }
                for (const last of nbrs[x]) {
                    if (!free(last) || !holds(floor, last)) continue;
                    const ahead = nbrs[x].find(i => state[i] === RED && nbrs[stone].includes(i) && nbrs[last].includes(i));
                    if (ahead === undefined) continue;
                    result.push({ groups: [...new Set([...groups, group[ahead]])], carrier: [...used, last], pattern });
                    break search;
                }
                const go = (next: number, cells: number[], to: Floor) => {
                    const key = `${next} ${floors.indexOf(to)}`;
                    const beyond = nbrs[next].find(i => free(i) && !cells.includes(i) && holds(to, i));
                    if (beyond === undefined || seen.has(key)) return;
                    seen.add(key);
                    queue.push({ stone: next, x: beyond, floor: to, used: [...used, ...cells, beyond], joined: to === floor ? joined : [...joined, to] });
                };
                for (const next of near) go(next, [next], floor);
                // Another group a bridge away from the floor: the ladder goes on along it, by a bridge of its own if need be.
                for (const { to, between } of besideOf(floor)) {
                    if (to === start || joined.includes(to)) continue;
                    const shared = between.filter(free);
                    if (shared.length < 2) continue;
                    for (const next of near) {
                        const pair = shared.filter(i => i !== next);
                        if (pair.length < 2) continue;
                        if (touches(next, to)) {
                            result.push({ groups: [...groups, ...to.groups], carrier: [...used, next, ...pair.slice(0, 2)], pattern });
                            break search;
                        }
                        go(next, [next, ...pair.slice(0, 2)], to);
                    }
                    for (const next of new Set(near.flatMap(i => nbrs[i]))) {
                        if (!free(next) || nbrs[stone].includes(next)) continue;
                        const jump = near.filter(i => nbrs[next].includes(i)), pair = shared.filter(i => i !== next && !jump.includes(i));
                        if (jump.length > 1 && pair.length > 1) go(next, [next, ...jump, ...pair.slice(0, 2)], to);
                    }
                }
            }
        }
        return result;
    }

    /**
     * Template instances, with carriers that do not overlap, that join some alternative's
     * terminals; null if there are none. Prefers the fewest links.
     */
    chain(state: Uint8Array, maxLinks = 4): Chain | null {
        this.placeLemmas();
        const key = keyOf(state) + maxLinks;
        let result = this.chains.get(key);
        if (result === undefined) {
            result = this.findChain(state, maxLinks);
            if (this.chains.size >= CACHE_SIZE) this.chains.clear();
            this.chains.set(key, result);
        }
        return result;
    }

    /**
     * The chain's links in `state`, each set of them that joins exactly a template's stones through
     * exactly its carrier, all of it empty, replaced by that template, until no such set is left:
     * two links or more, or one that is not a template (an OR link, a pivot...). Larger templates
     * first.
     */
    recompose(state: Uint8Array, links: Chain['links']): Chain['links'] {
        const placed = this.joining(state)
            .filter(({ instance, carrier }) => carrier.length > 1 && carrier.length === instance.carrier.length)
            .sort((a, b) => b.carrier.length - a.carrier.length);
        let result = links;
        for (let changed = true; changed;) {
            changed = false;
            for (const { instance, carrier, groups } of placed) {
                const cells = new Set(carrier);
                const inside = result.filter(link => link.groups.length && link.carrier.length && link.carrier.every(i => cells.has(i)));
                if (!inside.length || inside.length === 1 && this.library.templates.has(inside[0].pattern) || inside.reduce((sum, link) => sum + link.carrier.length, 0) !== cells.size) continue;
                const joined = new Set(inside.flatMap(link => link.groups));
                if (joined.size !== groups.length || groups.some(g => !joined.has(g))) continue;
                const link = { pattern: instance.pattern, carrier, groups };
                result = result.flatMap(other => other === inside[0] ? [link] : inside.includes(other) ? [] : [other]);
                changed = true;
            }
        }
        return result;
    }

    /** For `threat`: the links of the last position asked about, and of a stone on each of its cells. */
    private moveLinks = { key: '', before: [] as Link[], after: new Map<number, { group: Int32Array; old: Link[]; added: Link[] }>() };

    /**
     * The links Red has, and those a stone on the empty cell m would add, the stone being a group
     * of its own: it joins each group and edge it touches by a `direct` link.
     */
    private linksAfter(state: Uint8Array, m: number) {
        this.placeLemmas();
        const key = keyOf(state);
        if (this.moveLinks.key !== key) this.moveLinks = { key, before: this.links(state, redGroups(this.region, state)), after: new Map() };
        const cached = this.moveLinks.after.get(m);
        if (cached) return cached;
        const group = redGroups(this.region, state);
        group[m] = m;
        const after = withStone(state, m, RED);
        const keyOfLink = (link: Link) => `${link.pattern}|${link.groups}|${link.carrier.filter(i => i !== m)}`;
        const old = new Set(this.moveLinks.before.map(keyOfLink));
        const touched = new Set(this.region.graph[m].filter(j => j === this.region.size || state[j] === RED).map(j => group[j]));
        const result = {
            group,
            old: this.moveLinks.before.map(link => ({ ...link, carrier: link.carrier.filter(i => i !== m) })),
            added: [
                ...[...touched].map(g => ({ groups: [m, g], carrier: [], pattern: 'direct' })),
                ...this.links(after, group, redGroups(this.region, after)).filter(link => !old.has(keyOfLink(link))),
            ],
        };
        this.moveLinks.after.set(m, result);
        return result;
    }

    /**
     * How a Red stone on the empty cell m would connect Red with the links Red has and those of
     * the stone whose pattern `adds` accepts; null if it would not.
     */
    threat(state: Uint8Array, m: number, adds: (pattern: string) => boolean): Chain | null {
        const { group, old, added } = this.linksAfter(state, m);
        return this.chainOf(this.chainPath(withStone(state, m, RED), 6, group, [...old, ...added.filter(link => adds(link.pattern))]));
    }

    /** The patterns of the links a Red stone on the empty cell m would add. */
    addedPatterns(state: Uint8Array, m: number): string[] {
        return [...new Set(this.linksAfter(state, m).added.map(link => link.pattern))];
    }

    private findChain(state: Uint8Array, maxLinks: number): Chain | null {
        return this.chainOf(this.chainPath(state, maxLinks));
    }

    private chainOf(found: ReturnType<Solver['chainPath']>): Chain | null {
        return found && {
            carrier: [...found.path.flatMap(link => link.carrier), ...found.open],
            links: [...found.path.map(({ pattern, carrier, groups, threats, creation, creationCarrier, parts }) => ({ pattern, carrier, groups, threats, creation, creationCarrier, parts })), ...ladderLinks(found.open)],
        };
    }

    /** The chain's links, the alternative they reach, and its empty clear cells. */
    private chainPath(state: Uint8Array, maxLinks: number, group = redGroups(this.region, state), links = this.links(state, group)) {
        for (const alternative of this.alternatives) {
            const { nodes, clear } = alternative;
            if (clear.some(i => state[i] === BLUE)) continue;
            // Blue may take an empty clear cell: it is part of the carrier, and no link may use it.
            const open = clear.filter(i => state[i] === EMPTY);
            const targets = nodes.map(node => group[node]);
            if (targets.some(t => t === -1)) continue;
            const usable = open.length ? links.filter(link => !link.carrier.some(i => open.includes(i))) : links;
            const path = linkPath(usable, this.region.size + 1, maxLinks, [targets[0]], reached => targets.every(t => reached[t]));
            if (path) return { path, alternative, open };
        }
        return null;
    }

    /** Whether Red wins this position with `toMove` to play. */
    redWins(state: Uint8Array, toMove: Colour): boolean {
        return this.prove(this.filled(state), toMove, INFINITY, INFINITY).proof === 0;
    }

    /** Like redWins, but gives up, answering undefined, after searching `budget` positions. */
    tryRedWins(state: Uint8Array, toMove: Colour, budget: number): boolean | undefined {
        this.budget = budget;
        try {
            return this.redWins(state, toMove);
        } catch (error) {
            if (error instanceof OutOfBudget) return undefined;
            throw error;
        } finally {
            this.budget = Infinity;
        }
    }

    /** Takes as known whether Red wins this position, Blue to move, instead of searching it. */
    assume(state: Uint8Array, wins: boolean) {
        this.table.set(keyOf(this.filled(state)) + BLUE, wins ? { proof: 0, disproof: INFINITY } : { proof: INFINITY, disproof: 0 });
    }

    /**
     * After `redWins` or `tryRedWins` has settled this position: the winner's move in every
     * position of the proof, as `checkProof` reads it.
     */
    proofOf(state: Uint8Array, toMove: Colour): Proof {
        const winner = this.table.get(keyOf(this.filled(state)) + toMove)!.proof === 0 ? RED : BLUE;
        const proof: Proof = {};
        const seen = new Set<string>();
        const walk = (s: Uint8Array, mover: Colour) => {
            const key = keyOf(s) + mover;
            if (seen.has(key)) return;
            seen.add(key);
            const moves = this.evaluate(s, mover);
            if (typeof moves === 'boolean') return;
            if (mover !== winner) return moves.forEach(m => walk(this.child(s, m, mover), opponent(mover)));
            const m = this.provenMove(s, moves, mover, winner)!;
            proof[diffKey(state, s)] = m;
            walk(this.child(s, m, mover), opponent(mover));
        };
        walk(this.filled(state), toMove);
        return proof;
    }

    /** Among `moves` from the filled position s, one the search has proven wins for `winner`. */
    private provenMove(s: Uint8Array, moves: number[], mover: Colour, winner: Colour) {
        return moves.find(m => this.table.get(keyOf(this.child(s, m, mover)) + opponent(mover))?.[winner === RED ? 'proof' : 'disproof'] === 0);
    }

    /**
     * Whether `proof` shows that `winner` wins, checked by plain play rather than by the rules that
     * built it. The winner plays the stored moves, the loser tries every empty cell, dead ones
     * included. Where the proof has no move, the winner plays one after which `settled` holds, or
     * else the search's. A line ends where Red is connected or cut, or where `settled` holds: the
     * static rules find a win, and a plain minimax confirms it on the cells it needs.
     */
    checkProof(state: Uint8Array, toMove: Colour, winner: Colour, proof: Proof): boolean {
        const memo = new Map<string, boolean>(), plain = new Map<string, boolean>();
        const red = winner === RED;
        const settled = (s: Uint8Array) => {
            const key = `settled${keyOf(s)}`;
            return plain.get(key) ?? remember(plain, key, red ? this.redSettled(s, plain) : this.blueSettled(s, plain));
        };
        const holds = (s: Uint8Array, mover: Colour): boolean => {
            if (this.connected(s)) return red;
            if (this.cut(s)) return !red;
            const key = keyOf(s) + mover;
            const known = memo.get(key);
            if (known === undefined) {
                const other = opponent(mover);
                const child = (m: number) => withStone(s, m, mover);
                const empties = emptyCells(s);
                const f = mover === winner ? this.filled(s) : s;
                const stored = mover === winner ? proof[diffKey(state, f)] : undefined;
                let result: boolean;
                if (stored !== undefined) result = s[stored] === EMPTY && holds(child(stored), other);
                else if (settled(s)) result = true;
                else if (mover !== winner) result = empties.every(m => holds(child(m), other));
                else {
                    const searched = () => {
                        if (this.redWins(f, mover) !== red) return undefined;
                        const moves = this.evaluate(f, mover);
                        return typeof moves === 'boolean' ? undefined : this.provenMove(f, moves, mover, winner);
                    };
                    const m = empties.find(m => settled(child(m))) ?? searched();
                    result = m !== undefined && holds(child(m), other);
                }
                return remember(memo, key, result);
            }
            return known;
        };
        return holds(state, toMove);
    }

    /**
     * Whether Red has won with Blue to move, by the AND rule: the chain finder's links have carriers
     * apart from each other and from the empty clear cells, join the alternative's terminals, and
     * each holds alone, every other empty cell Blue's, by a plain minimax. A link of more than
     * `PLAIN_CELLS` cells is taken as the chain finder says.
     */
    private redSettled(s: Uint8Array, memo: Map<string, boolean>): boolean {
        const f = this.filled(s);
        const found = this.chain(f) && this.chainPath(f, 4);
        if (!found) return false;
        const n = this.region.size;
        const used = new Set(found.open);
        const root = Array.from({ length: n + 1 }, (_, i) => i);
        const find = (i: number): number => root[i] === i ? i : root[i] = find(root[i]);
        const group = redGroups(this.region, s);
        for (const { groups, carrier } of found.path) {
            if (carrier.some(i => used.has(i) || s[i] !== EMPTY)) return false;
            carrier.forEach(i => used.add(i));
            if (carrier.length <= PLAIN_CELLS && !this.plainWins(s, BLUE, carrier, BLUE, groups, memo)) return false;
            for (const g of groups) root[find(g)] = find(groups[0]);
        }
        const ends = found.alternative.nodes.map(node => group[node]);
        return ends.every(g => g !== -1 && find(g) === find(ends[0]));
    }

    /**
     * Whether Blue has won with Red to move: Blue's bridges or wall, by a plain minimax on their
     * cells, every other empty cell Red's. More than `PLAIN_CELLS` cells are taken as the rules say.
     */
    private blueSettled(s: Uint8Array, memo: Map<string, boolean>): boolean {
        const f = this.filled(s);
        const cells = this.bridgeCut(f) ?? this.blueChain(f);
        return cells !== null && (cells.length > PLAIN_CELLS || !this.plainWins(s, RED, cells.filter(i => s[i] === EMPTY), RED, null, memo));
    }

    /**
     * Whether Red wins by plain play on `cells`, every other empty cell `rest`'s: joining the
     * nodes `ends` if given, else reaching the goal.
     */
    private plainWins(s: Uint8Array, toMove: Colour, cells: number[], rest: Colour, ends: number[] | null, memo: Map<string, boolean>): boolean {
        const t = s.map((c, i) => c === EMPTY && !cells.includes(i) ? rest : c);
        const joins = (ends: number[], pass: (i: number) => boolean) => {
            const seen = reach(this.region, ends[0], pass);
            return ends.every(node => seen[node]);
        };
        const play = (mover: Colour): boolean => {
            if (ends ? joins(ends, i => t[i] === RED) : this.connected(t)) return true;
            if (ends ? !joins(ends, i => t[i] !== BLUE) : this.cut(t)) return false;
            const key = `${ends}|${keyOf(t)}${mover}`;
            return memo.get(key) ?? remember(memo, key, cells.filter(i => t[i] === EMPTY)[mover === RED ? 'some' : 'every'](i => {
                t[i] = mover;
                const wins = play(opponent(mover));
                t[i] = EMPTY;
                return wins;
            }));
        };
        return play(toMove);
    }

    /** The position with its dead cells filled with Blue, as the search sees it. */
    filled(state: Uint8Array) {
        const s = state.slice();
        this.fillDead(s);
        return s;
    }

    /** The position after `mover` plays m, dead cells filled. */
    child(s: Uint8Array, m: number, mover: Colour) {
        const child = withStone(s, m, mover);
        this.fillDead(child);
        return child;
    }

    /**
     * A filled position's outcome if it is plain (whether Red wins), or the moves worth trying
     * there, best first: the player's mustplay, which leaves out moves that lose to a threat outright.
     */
    evaluate(s: Uint8Array, toMove: Colour): boolean | number[] {
        if (this.connected(s)) return true;
        if (this.cut(s) || this.bridgeCut(s) || this.blueChain(s)) return false;
        if (this.chain(s)) return true;

        const empties = emptyCells(s);

        if (toMove === RED) {
            for (const m of empties) {
                s[m] = RED;
                const wins = this.connection(s) !== null;
                s[m] = EMPTY;
                if (wins) return true;
            }
            // Red's mustplay: wherever Blue would cut, cut with bridges, or leave two cells that
            // cut, Red has to play there or in what that relies on.
            let must = new Set(empties);
            for (const b of empties) {
                s[b] = BLUE;
                const bridges = this.cut(s) ? [] : this.bridgeCut(s) ?? this.blueChain(s);
                // Red can win with a clear cell still empty, so Blue's threat to take one binds nothing.
                const bottlenecks = bridges ? [] : this.bottlenecks(s, false);
                s[b] = EMPTY;
                if (!bridges && bottlenecks.length < 2) continue;
                const area = new Set([b, ...(bridges ?? bottlenecks)]);
                must = new Set([...must].filter(i => area.has(i)));
                if (must.size === 0) return false;
            }
            // Moves that bring Red closest to connecting first.
            return [...must].map(m => {
                s[m] = RED;
                const d = this.distance(s);
                s[m] = EMPTY;
                return [m, d];
            }).sort((a, b) => a[1] - b[1]).map(([m]) => m);
        }

        // Blue's mustplay: every Red move that would connect outright must be answered inside it.
        let must = new Set(empties);
        const hits = new Map<number, number>();
        for (const m of empties) {
            s[m] = RED;
            const threat = this.connection(s)?.carrier;
            s[m] = EMPTY;
            if (threat === undefined) continue;
            const area = new Set([m, ...threat]);
            must = new Set([...must].filter(i => area.has(i)));
            for (const i of area) hits.set(i, (hits.get(i) ?? 0) + 1);
            if (must.size === 0) return true;
        }
        // Cells that cut outright first, then those inside the most threats.
        const cuts = new Set(this.bottlenecks(s));
        const score = (i: number) => (cuts.has(i) ? 1000 : 0) + (hits.get(i) ?? 0);
        return [...must].sort((a, b) => score(b) - score(a));
    }

    /**
     * Depth-first proof-number search: it keeps, for each position, how many positions at
     * least must still be solved to prove it (proof) or disprove it (disproof), and always
     * works on the line that is cheapest to settle. A Red move is as hard to prove as all of
     * Blue's answers together, so lines where Blue has few sensible answers come first.
     */
    private prove(s: Uint8Array, toMove: Colour, proof: number, disproof: number): Entry {
        const key = keyOf(s) + toMove;
        let entry = this.table.get(key);
        if (!entry) {
            this.nodes++;
            if (--this.budget < 0) throw new OutOfBudget();
            const expanded = this.evaluate(s, toMove);
            entry = typeof expanded === 'boolean'
                ? (expanded ? { proof: 0, disproof: INFINITY } : { proof: INFINITY, disproof: 0 })
                : { proof: 1, disproof: 1, moves: expanded };
            this.table.set(key, entry);
        }
        const moves = entry.moves;
        if (!moves) return entry;
        const other = opponent(toMove);
        // Red needs one move that wins (an OR node), Blue needs one that cuts.
        const [mine, theirs] = toMove === RED ? ['proof', 'disproof'] as const : ['disproof', 'proof'] as const;
        const limit = { proof, disproof };
        const children = moves.map(m => this.child(s, m, toMove));
        for (;;) {
            const entries = children.map(c => this.table.get(keyOf(c) + other) ?? { proof: 1, disproof: 1 });
            entry[mine] = Math.min(...entries.map(e => e[mine]));
            entry[theirs] = Math.min(INFINITY, entries.reduce((sum, e) => sum + e[theirs], 0));
            if (entry.proof >= limit.proof || entry.disproof >= limit.disproof) break;
            let best = 0, second = INFINITY;
            entries.forEach((e, i) => {
                if (e[mine] < entries[best][mine]) best = i;
            });
            entries.forEach((e, i) => {
                if (i !== best) second = Math.min(second, e[mine]);
            });
            const childLimit = { proof: 0, disproof: 0 };
            childLimit[mine] = Math.min(limit[mine], second + 1);
            childLimit[theirs] = limit[theirs] - entry[theirs] + entries[best][theirs];
            this.prove(children[best], other, childLimit.proof, childLimit.disproof);
        }
        if (entry.proof === 0 || entry.disproof === 0) delete entry.moves;
        return entry;
    }

    /**
     * The empty cells where a Blue stone would cut every alternative: for each alternative, the
     * articulation points of the non-blue graph that separate its first terminal from another,
     * found with one depth-first search rooted at that terminal; `clears`: and its clear cells.
     */
    private bottlenecks(s: Uint8Array, clears = true): number[] {
        const n = this.region.size;
        let result: number[] | null = null;
        for (const { nodes, clear } of this.alternatives) {
            const root = nodes[0];
            const isTerminal = new Uint8Array(n + 1);
            for (const node of nodes) isTerminal[node] = 1;
            const disc = new Int32Array(n + 1).fill(-1);
            const low = new Int32Array(n + 1);
            const holdsTerminal = new Uint8Array(n + 1);
            const separators = new Set<number>();
            let time = 0;
            const visit = (v: number) => {
                disc[v] = low[v] = time++;
                holdsTerminal[v] = isTerminal[v];
                for (const w of this.region.graph[v]) {
                    if (w !== n && s[w] === BLUE) continue;
                    if (disc[w] === -1) {
                        visit(w);
                        low[v] = Math.min(low[v], low[w]);
                        if (holdsTerminal[w]) {
                            holdsTerminal[v] = 1;
                            if (v !== root && low[w] >= disc[v] && v !== n && s[v] === EMPTY) separators.add(v);
                        }
                    } else {
                        low[v] = Math.min(low[v], disc[w]);
                    }
                }
            };
            visit(root);
            const alreadyCut = nodes.some(node => disc[node] === -1) || clear.some(i => s[i] === BLUE);
            const cells = alreadyCut ? emptyCells(s) : [...separators, ...clears ? clear.filter(i => s[i] === EMPTY) : []];
            result = result === null ? cells : result.filter(i => cells.includes(i));
        }
        return result ?? [];
    }

    /**
     * Whether Blue has cut every alternative with bridges: pairs of cells Red cannot both get,
     * that do not overlap, and without which Red has no path. Returns those cells, or null.
     */
    bridgeCut(s: Uint8Array): number[] | null {
        const blue = (i: number) => i === -1 || s[i] === BLUE;
        const active = this.region.gaps.filter(g => s[g.x] === EMPTY && s[g.y] === EMPTY && blue(g.p) && blue(g.q));
        if (active.length === 0) return null;
        const count = new Map<number, number>();
        for (const g of active) for (const c of [g.x, g.y]) count.set(c, (count.get(c) ?? 0) + 1);
        active.sort((a, b) => count.get(a.x)! + count.get(a.y)! - count.get(b.x)! - count.get(b.y)!);
        const used = new Set<number>();
        const blocked = new Set<number>();
        const n = this.region.size;
        for (const g of active) {
            if (used.has(g.x) || used.has(g.y)) continue;
            used.add(g.x);
            used.add(g.y);
            blocked.add(g.x * (n + 1) + g.y);
            blocked.add(g.y * (n + 1) + g.x);
        }
        return this.cut(s, (a, b) => blocked.has(a * (n + 1) + b)) ? [...used] : null;
    }

    /**
     * How many more stones Red needs to connect the first alternative, counting empty cells on
     * the shortest path.
     */
    private distance(s: Uint8Array): number {
        const n = this.region.size;
        const [{ nodes }] = this.alternatives;
        const dist = new Int32Array(n + 1).fill(1 << 20);
        const deque: number[] = [nodes[0]];
        dist[nodes[0]] = 0;
        while (deque.length) {
            const cell = deque.shift()!;
            for (const other of this.region.graph[cell]) {
                if (other !== n && s[other] === BLUE) continue;
                const step = other === n || s[other] === RED ? 0 : 1;
                if (dist[cell] + step < dist[other]) {
                    dist[other] = dist[cell] + step;
                    if (step === 0) deque.unshift(other);
                    else deque.push(other);
                }
            }
        }
        return Math.max(...nodes.map(node => dist[node]));
    }
}
