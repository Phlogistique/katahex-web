/*
 * The solver's soundness against a plain minimax search, on random regions with or without an edge
 * and random stones (seeded): redWins agrees for both players to move, a chain means Red wins with
 * Blue to move, and Blue's bridge cuts and walls mean Blue wins with Red to move. Each with and
 * without the OR rule. And the chain finder places an edge template against a red group.
 */
import { expect, test } from 'vitest';
import { problemById } from './cards.js';
import { allPatterns, lemmaOf, setupOf } from './engine.js';
import type { Hex } from './geometry.js';
import { BLUE, type Colour, EDGE, EMPTY, emptyCells, type Goal, opponent, RED, Region, Solver } from './solver.js';

const REGIONS = 15;
const MAX_EMPTY = 10;

let seed = 1;
const random = () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];

const minimax = (solver: Solver, s: Uint8Array, toMove: Colour, memo: Map<string, boolean>): boolean => {
    if (solver.connected(s)) return true;
    if (solver.cut(s)) return false;
    const key = String.fromCharCode(...s, toMove);
    if (!memo.has(key)) {
        const moves = emptyCells(s);
        memo.set(key, moves[toMove === RED ? 'some' : 'every'](i => {
            s[i] = toMove;
            const wins = minimax(solver, s, opponent(toMove), memo);
            s[i] = EMPTY;
            return wins;
        }));
    }
    return memo.get(key)!;
};

/** A random connected region of 12 to 27 cells on rows 1 to 6, touching the edge if it has one. */
const randomRegion = () => {
    const height = 2 + Math.floor(random() * 5), width = 3 + Math.floor(random() * 6), size = 12 + Math.floor(random() * 16);
    const cells = new Map<string, Hex>([['0,1', { c: 0, r: 1 }]]);
    for (let tries = 0; cells.size < size && tries < 2000; tries++) {
        const h = pick([...cells.values()]);
        const [dc, dr] = pick([[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]);
        const o = { c: h.c + dc, r: h.r + dr };
        if (o.r >= 1 && o.r <= height && o.c + o.r / 2 >= -1 && o.c + o.r / 2 <= width) cells.set(`${o.c},${o.r}`, o);
    }
    return new Region([...cells.values()], random() < 0.7);
};

test('the solver agrees with a plain minimax search on random regions', () => {
    const library = allPatterns();
    const failures: string[] = [];
    for (let r = 0; r < REGIONS; r++) {
        const region = randomRegion();
        const inland = [...region.hexes.keys()].filter(i => region.hexes[i].r >= 2);
        if (inland.length < 2) continue;
        const [a, b] = [pick(inland), pick(inland)];
        if (a === b) continue;
        const goal: Goal = region.onEdge.some(Boolean) ? pick([[[a, EDGE]], [[a, b, EDGE]], [[a, EDGE], [b, EDGE]], [[a, b]]]) : [[a, b]];
        const solvers = [new Solver(region, goal, library), new Solver(region, goal, library, false)];
        for (let trial = 0; trial < 30; trial++) {
            const s = new Uint8Array(region.size);
            for (const t of goal.length === 1 ? goal[0] : [a]) if (t !== EDGE) s[t] = RED;
            const empties = emptyCells(s).sort(() => random() - 0.5);
            for (const i of empties.slice(0, Math.max(empties.length - MAX_EMPTY, Math.floor(random() * 4)))) s[i] = random() < 0.45 ? RED : BLUE;
            const memo = new Map<string, boolean>();
            const expected = { [RED]: minimax(solvers[0], s.slice(), RED, memo), [BLUE]: minimax(solvers[0], s.slice(), BLUE, memo) };
            const fail = (what: string) => failures.push(`${what}: goal ${JSON.stringify(goal)}, ${region.hexes.map((h, i) => `${h.c},${h.r}${'.RB'[s[i]]}`).join(' ')}`);
            for (const solver of solvers) {
                const rule = solver.orRule ? 'with the OR rule' : 'without the OR rule';
                for (const toMove of [RED, BLUE] as const) {
                    if (solver.redWins(s, toMove) !== expected[toMove]) fail(`redWins ${rule}, ${toMove === RED ? 'Red' : 'Blue'} to move, differs from minimax`);
                }
                if (solver.chain(s) && !expected[BLUE]) fail(`a chain ${rule} joins a position Blue wins`);
                if ((solver.bridgeCut(s) || solver.blueChain(s)) && expected[RED]) fail(`Blue's bridges or wall ${rule} cut a position Red wins`);
            }
        }
    }
    expect(failures).toEqual([]);
}, 120000);

test('the ziggurat connects to a red group that touches its whole bottom row', () => {
    const library = ['bridge', 'ziggurat'].map(id => lemmaOf(problemById.get(id)!)!);
    for (const id of ['interior-ziggurat', 'interior-ziggurat-2']) {
        const { region, goal, start } = setupOf(problemById.get(id)!);
        expect(new Solver(region, goal, library, false).chain(start)?.links.map(link => link.pattern), id).toEqual(['ziggurat']);
    }
});
