/*
 * An exact solver for the small regions the trainer quizzes on: a template's carrier, or a
 * puzzle's visible cells. Every cell outside the region counts as Blue's.
 *
 * Red wins when some goal alternative has all its terminals (stones, or the edge) in one red
 * group. The search is a plain and/or tree with a transposition table, made fast enough by
 * three things a Hex player also uses:
 *   - dead cells (whose non-blue neighbours all touch each other) are filled with Blue;
 *   - known templates prove a connection without reading it out: Red has won if the terminals
 *     are chained by template instances whose carriers do not overlap (the AND rule);
 *   - Blue's mustplay: wherever Red has a move that would make such a chain, Blue has to play
 *     on that move or inside the chain's carrier.
 * The same chain finder tells the player when a line is over: Red is connected by templates
 * they already know.
 */

import { ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey, neighbours } from './geometry.js';

export const EMPTY = 0;
export const RED = 1;
export const BLUE = 2;
export type Colour = typeof EMPTY | typeof RED | typeof BLUE;

/** A goal terminal: a cell index, or Red's edge. */
export const EDGE = -1;

export type Goal = number[][];

/** A virtual connection, as a library entry: these stones connect to each other (and the edge). */
export interface Pattern {
    id: string;
    /** The stones it connects. */
    red: Hex[];
    /** Other red stones it needs, which it does not necessarily connect. */
    helpers?: Hex[];
    /** The empty cells the connection needs, stones excluded. */
    carrier: Hex[];
    edge: boolean;
}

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

    constructor(readonly hexes: Hex[], hasEdge: boolean) {
        hexes.forEach((h, i) => this.index.set(hexKey(h), i));
        this.nbrs = hexes.map(h => neighbours(h).map(n => this.at(n)).filter((i): i is number => i !== undefined));
        this.onEdge = hexes.map(h => hasEdge && h.r === 1);
        this.edgeNode = hexes.length;
        this.graph = [
            ...this.nbrs.map((list, i) => this.onEdge[i] ? [...list, this.edgeNode] : list),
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

    at(h: Hex): number | undefined {
        return this.index.get(hexKey(h));
    }

    get size() {
        return this.hexes.length;
    }
}

/** A pattern placed on a region. */
export interface Instance {
    pattern: string;
    red: number[];
    /** Red stones it needs and does not connect, and the empty cells it needs. */
    carrier: number[];
    helpers: number[];
    edge: boolean;
}

export const placePatterns = (region: Region, patterns: Pattern[]): Instance[] => {
    const seen = new Set<string>();
    const result: Instance[] = [];
    for (const pattern of patterns) {
        for (const transform of pattern.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES) {
            const red = pattern.red.map(transform);
            const carrier = pattern.carrier.map(transform);
            const anchor = red[0];
            for (const target of region.hexes) {
                const dc = target.c - anchor.c;
                const dr = pattern.edge ? 0 : target.r - anchor.r;
                if (pattern.edge && target.r !== anchor.r) continue;
                const place = (h: Hex) => region.at({ c: h.c + dc, r: h.r + dr });
                const redCells = red.map(place);
                const carrierCells = carrier.map(place);
                const helperCells = (pattern.helpers ?? []).map(transform).map(place);
                if ([...redCells, ...carrierCells, ...helperCells].includes(undefined)) continue;
                const instance: Instance = {
                    pattern: pattern.id,
                    red: redCells as number[],
                    carrier: carrierCells as number[],
                    helpers: helperCells as number[],
                    edge: pattern.edge,
                };
                const id = `${pattern.id}|${[...instance.red].sort()}|${[...instance.carrier].sort()}`;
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

const terminalNode = (region: Region, terminal: number) => terminal === EDGE ? region.edgeNode : terminal;

/** A link between Red's groups: the empty cells it needs, and the groups it joins. */
interface Link {
    groups: number[];
    carrier: number[];
    pattern: string;
}

export interface Chain {
    carrier: number[];
    links: { pattern: string; carrier: number[] }[];
}

class OutOfBudget extends Error {}

export class Solver {
    readonly instances: Instance[];
    private table = new Map<string, boolean>();
    /** Positions searched, for measuring. */
    nodes = 0;
    /** Positions the current call may still search before it gives up with OutOfBudget. */
    private budget = Infinity;

    constructor(
        readonly region: Region,
        readonly goal: Goal,
        patterns: Pattern[],
        /** Whether two groups with two common empty neighbours count as connected, as a bridge. */
        readonly doubleLinks = true,
    ) {
        this.instances = placePatterns(region, patterns);
    }

    connected(state: Uint8Array): boolean {
        const group = redGroups(this.region, state);
        return this.goal.some(alternative => {
            const ids = alternative.map(t => group[terminalNode(this.region, t)]);
            return ids[0] !== -1 && ids.every(id => id === ids[0]);
        });
    }

    /** Whether Blue has separated every alternative's terminals. */
    cut(state: Uint8Array): boolean {
        const n = this.region.size;
        return this.goal.every(alternative => {
            const nodes = alternative.map(t => terminalNode(this.region, t));
            if (nodes.some(node => node !== n && state[node] === BLUE)) return true;
            const seen = new Uint8Array(n + 1);
            const stack = [nodes[0]];
            seen[nodes[0]] = 1;
            while (stack.length) {
                const cell = stack.pop()!;
                for (const other of this.region.graph[cell]) {
                    if (!seen[other] && (other === n || state[other] !== BLUE)) {
                        seen[other] = 1;
                        stack.push(other);
                    }
                }
            }
            return nodes.some(node => !seen[node]);
        });
    }

    /** Fills with Blue every empty cell whose non-blue neighbours are all adjacent to each other. */
    fillDead(state: Uint8Array) {
        const n = this.region.size;
        const terminals = new Set(this.goal.flat());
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

    private links(state: Uint8Array, group: Int32Array): Link[] {
        const n = this.region.size;
        const result: Link[] = [];
        for (const instance of this.instances) {
            if (instance.red.some(i => state[i] !== RED) || instance.helpers.some(i => state[i] !== RED)) continue;
            if (instance.carrier.some(i => state[i] === BLUE)) continue;
            const groups = new Set(instance.red.map(i => group[i]));
            if (instance.edge) groups.add(n);
            if (groups.size < 2) continue;
            result.push({
                groups: [...groups],
                carrier: instance.carrier.filter(i => state[i] === EMPTY),
                pattern: instance.pattern,
            });
        }
        if (this.doubleLinks) {
            // Two groups that share two empty neighbours are connected, whatever their shape.
            const shared = new Map<string, number[]>();
            for (let i = 0; i < n; i++) {
                if (state[i] !== EMPTY) continue;
                const touching = new Set<number>();
                for (const j of this.region.nbrs[i]) if (state[j] === RED) touching.add(group[j]);
                if (this.region.onEdge[i]) touching.add(n);
                const ids = [...touching].sort((a, b) => a - b);
                for (let a = 0; a < ids.length; a++) {
                    for (let b = a + 1; b < ids.length; b++) {
                        const pair = `${ids[a]},${ids[b]}`;
                        shared.set(pair, [...(shared.get(pair) ?? []), i]);
                    }
                }
            }
            for (const [pair, cells] of shared) {
                if (cells.length >= 2) {
                    result.push({ groups: pair.split(',').map(Number), carrier: cells.slice(0, 2), pattern: 'double' });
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
        const group = redGroups(this.region, state);
        const links = this.links(state, group);
        for (const alternative of this.goal) {
            const targets = alternative.map(t => group[terminalNode(this.region, t)]);
            if (targets.some(t => t === -1)) continue;
            const used = new Set<number>();
            const path: Link[] = [];
            const search = (reached: Set<number>, depth: number): boolean => {
                if (targets.every(t => reached.has(t))) return true;
                if (depth === 0) return false;
                for (const link of links) {
                    if (!link.groups.some(g => reached.has(g)) || link.groups.every(g => reached.has(g))) continue;
                    if (link.carrier.some(i => used.has(i))) continue;
                    link.carrier.forEach(i => used.add(i));
                    path.push(link);
                    if (search(new Set([...reached, ...link.groups]), depth - 1)) return true;
                    path.pop();
                    link.carrier.forEach(i => used.delete(i));
                }
                return false;
            };
            for (let depth = 0; depth <= maxLinks; depth++) {
                if (search(new Set([targets[0]]), depth)) {
                    return {
                        carrier: path.flatMap(link => link.carrier),
                        links: path.map(link => ({ pattern: link.pattern, carrier: link.carrier })),
                    };
                }
            }
        }
        return null;
    }

    /** Whether Red wins this position with `toMove` to play. */
    redWins(state: Uint8Array, toMove: Colour): boolean {
        const s = state.slice();
        this.fillDead(s);
        const key = String.fromCharCode(...s) + toMove;
        let result = this.table.get(key);
        if (result === undefined) {
            result = this.search(s, toMove);
            this.table.set(key, result);
        }
        return result;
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

    private search(s: Uint8Array, toMove: Colour): boolean {
        this.nodes++;
        if (--this.budget < 0) throw new OutOfBudget();
        if (this.connected(s)) return true;
        if (this.cut(s) || this.bridgeCut(s)) return false;
        if (this.chain(s)) return true;

        const empties: number[] = [];
        for (let i = 0; i < s.length; i++) if (s[i] === EMPTY) empties.push(i);

        if (toMove === RED) {
            for (const m of empties) {
                s[m] = RED;
                const wins = this.connected(s) || this.chain(s) !== null;
                s[m] = EMPTY;
                if (wins) return true;
            }
            // Red's mustplay: wherever Blue would cut, cut with bridges, or leave two cells that
            // cut, Red has to play there or in what that relies on.
            let must = new Set(empties);
            for (const b of empties) {
                s[b] = BLUE;
                const bridges = this.cut(s) ? [] : this.bridgeCut(s);
                const bottlenecks = bridges ? [] : this.bottlenecks(s);
                s[b] = EMPTY;
                if (!bridges && bottlenecks.length < 2) continue;
                const area = new Set([b, ...(bridges ?? bottlenecks)]);
                must = new Set([...must].filter(i => area.has(i)));
                if (must.size === 0) return false;
            }
            for (const m of must) {
                s[m] = RED;
                const wins = this.redWins(s, BLUE);
                s[m] = EMPTY;
                if (wins) return true;
            }
            return false;
        }

        // Blue's mustplay: every Red move that would connect outright must be answered inside it.
        let must = new Set(empties);
        const hits = new Map<number, number>();
        for (const m of empties) {
            s[m] = RED;
            const threat = this.connected(s) ? [] : this.chain(s)?.carrier;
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
        const order = [...must].sort((a, b) => score(b) - score(a));
        for (const b of order) {
            s[b] = BLUE;
            const redHolds = this.redWins(s, RED);
            s[b] = EMPTY;
            if (!redHolds) return false;
        }
        return true;
    }

    /**
     * The empty cells where a Blue stone would cut every alternative: for each alternative, the
     * articulation points of the non-blue graph that separate its first terminal from another,
     * found with one depth-first search rooted at that terminal.
     */
    private bottlenecks(s: Uint8Array): number[] {
        const n = this.region.size;
        let result: number[] | null = null;
        for (const alternative of this.goal) {
            const nodes = alternative.map(t => terminalNode(this.region, t));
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
            const alreadyCut = nodes.some(node => disc[node] === -1);
            const cells = alreadyCut
                ? [...s.keys()].filter(i => s[i] === EMPTY)
                : [...separators];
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
        const cut = this.goal.every(alternative => {
            const nodes = alternative.map(t => terminalNode(this.region, t));
            if (nodes.some(node => node !== n && s[node] === BLUE)) return true;
            const seen = new Uint8Array(n + 1);
            const stack = [nodes[0]];
            seen[nodes[0]] = 1;
            while (stack.length) {
                const cell = stack.pop()!;
                for (const other of this.region.graph[cell]) {
                    if (seen[other] || (other !== n && s[other] === BLUE) || blocked.has(cell * (n + 1) + other)) continue;
                    seen[other] = 1;
                    stack.push(other);
                }
            }
            return nodes.some(node => !seen[node]);
        });
        return cut ? [...used] : null;
    }

    /** The cells where `mover` can play and win. */
    winningMoves(state: Uint8Array, mover: typeof RED | typeof BLUE): number[] {
        const result: number[] = [];
        for (let i = 0; i < state.length; i++) {
            if (state[i] !== EMPTY) continue;
            const s = state.slice();
            s[i] = mover;
            const redWins = this.redWins(s, mover === RED ? BLUE : RED);
            if (redWins === (mover === RED)) result.push(i);
        }
        return result;
    }
}
