/*
 * Tests the solver. Run from ui/:
 *   npx esbuild scripts/test-solver.ts --bundle --platform=node --outfile=/tmp/test.cjs && node /tmp/test.cjs
 *
 * - Exhaustive: on small positions (catalogue diagrams with random stones added), redWins agrees
 *   with a plain minimax search that knows no templates.
 * - Links: positions where the chain finder joins the terminals with a pivot are won by Red
 *   according to the minimax search. The exhaustive test alone meets too few of them.
 * - Ladders: the local fact ladders.ts relies on for 3rd row ladders, and positions joined by a
 *   ladder link into a proven escape are won by Red according to the minimax search.
 * - Turns: each switchback's proof positions as the end of a ladder (ladders.ts, turnOf), and
 *   on random positions, every way back that the solver accepts is won by Red by minimax.
 * - Golden: on the stored templates small enough to solve quickly, the solver gives the same
 *   results, the same number of positions searched and the same proofs as when
 *   scripts/solver-golden.json was written. A change that only makes the solver faster keeps
 *   them; a change to what it knows does not, and then `node /tmp/test.cjs --update` rewrites the
 *   file, once the exhaustive test and check-proofs.ts pass.
 */
import { readFileSync, writeFileSync } from 'fs';
import catalogue from '../src/templates/data/catalogue.json';
import { type Card, cardOf, CARDS, type Entry, problemById } from '../src/templates/cards.js';
import { allPatterns, lemmaOf, proofSetupOf, setupOf, type TemplateProofs, withoutCell } from '../src/templates/engine.js';
import type { Hex } from '../src/templates/geometry.js';
import { type Escape, escapeOf, PASS, turnOf } from '../src/templates/ladders.js';
import { BLUE, clear, type Colour, EDGE, EMPTY, type Pattern, RED, Region, redGroups, Solver, wayBack } from '../src/templates/solver.js';
import { goalOf, positionFromHexboard } from '../src/templates/template.js';
import { readProofs } from './proofs.js';

const GOLDEN = 'scripts/solver-golden.json';
/** Positions a golden template's validity proof may take, for the template to be in the file. */
const GOLDEN_NODES = 1000;
const MAX_EMPTY = 12;

/** A seeded random number generator (mulberry32), so that every run tests the same positions. */
const random = (() => {
    let seed = 1;
    return () => {
        seed = seed + 0x6d2b79f5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
})();

const hash = (value: unknown) => {
    let h = 0x811c9dc5;
    for (const ch of JSON.stringify(value)) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
    return (h >>> 0).toString(16);
};

/**
 * Whether Red wins, by trying every move until the terminals are connected or cut. A ladder stone
 * joined by templates counts as a ladder (see "Ladder creation templates" in the README), so a
 * chain that ends in a ladder link wins too.
 */
const minimax = (solver: Solver, s: Uint8Array, toMove: Colour, memo: Map<string, boolean>): boolean => {
    if (solver.connected(s) || solver.chain(s)?.links.some(link => link.pattern === 'ladder')) return true;
    if (solver.cut(s)) return false;
    const key = s.join('') + toMove;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const other = toMove === RED ? BLUE : RED;
    let result = toMove !== RED;
    for (let i = 0; i < s.length; i++) {
        if (s[i] !== EMPTY) continue;
        s[i] = toMove;
        const redWins = minimax(solver, s, other, memo);
        s[i] = EMPTY;
        if (redWins === (toMove === RED)) {
            result = redWins;
            break;
        }
    }
    memo.set(key, result);
    return result;
};

const library: Pattern[] = allPatterns();
const records = readProofs();
const isProblem = (card: Card | null): card is Card => !!card && ['template', 'pivot', 'puzzle'].includes(card.kind);
const diagrams = [...CARDS, ...(catalogue as Entry[]).map(entry => cardOf(entry, () => true))].filter(isProblem);

let failures = 0;
let checked = 0;
const exhaustiveStart = performance.now();
for (const card of diagrams) {
    const { region, start, goal } = setupOf(card);
    const empties = [...start.keys()].filter(i => start[i] === EMPTY);
    if (empties.length > 20) continue;
    const solver = new Solver(region, goal, library);
    for (let trial = 0; trial < 6; trial++) {
        const s = start.slice();
        const order = [...empties].sort(() => random() - 0.5);
        const filled = Math.max(empties.length - MAX_EMPTY, Math.floor(random() * Math.min(6, empties.length)));
        for (const i of order.slice(0, filled)) s[i] = random() < 0.5 ? RED : BLUE;
        for (const toMove of [RED, BLUE] as const) {
            const expected = minimax(solver, s.slice(), toMove, new Map());
            const actual = solver.redWins(s, toMove);
            checked++;
            if (actual !== expected) {
                failures++;
                console.log(`exhaustive: ${card.id} ${s.join('')} ${toMove === RED ? 'Red' : 'Blue'} to move: solver says ${actual}, minimax ${expected}`);
            }
        }
    }
}
console.log(`exhaustive: ${checked} positions, ${Math.round((performance.now() - exhaustiveStart) / 1000)} s`);

const pivots = new Set(library.filter(p => p.pivot || p.creation).map(p => p.id));
let linked = 0;
for (const card of diagrams) {
    const { region, start, goal } = setupOf(card);
    const empties = [...start.keys()].filter(i => start[i] === EMPTY);
    if (empties.length > 26) continue;
    const solver = new Solver(region, goal, library);
    for (let trial = 0; trial < 100; trial++) {
        const s = start.slice();
        const order = [...empties].sort(() => random() - 0.5);
        const filled = Math.max(empties.length - MAX_EMPTY - 2, Math.floor(random() * 6));
        for (const i of order.slice(0, filled)) s[i] = random() < 0.4 ? RED : BLUE;
        if (solver.connected(s) || !solver.chain(s)?.links.some(link => pivots.has(link.pattern))) continue;
        linked++;
        if (!minimax(solver, s, BLUE, new Map())) {
            failures++;
            console.log(`links: ${card.id} ${s.join('')}: a pivot or creation link joins a position Blue wins`);
        }
    }
}
console.log(`links: ${linked} positions joined by a pivot or a creation template`);

// What makes a creation template a link (Solver.creationLinks): if Blue plays outside it before
// Red has a ladder, Red connects inside it. Blue playing outside is the cell `pass`, which Red
// may not take; once it is Blue's, a ladder no longer counts.
const expand = (Solver.prototype as unknown as { expand: (s: Uint8Array, toMove: Colour) => boolean | number[] }).expand;
let pass = -1;
(Solver.prototype as unknown as { expand: typeof expand }).expand = function (this: Solver, s, toMove) {
    const moves = expand.call(this, s, toMove);
    if (toMove !== RED || typeof moves === 'boolean') return moves;
    const kept = moves.filter(m => m !== pass);
    return kept.length ? kept : false;
};
for (const pattern of library.filter(p => p.creation)) {
    const position = positionFromHexboard(problemById.get(pattern.id)!.hexboard);
    const region = new Region([...position.region, { c: 100, r: 3 }], true);
    pass = region.size - 1;
    const goal = goalOf(position, region).map(alternative => alternative.includes(EDGE) ? alternative : [...alternative, clear(pass)]);
    const start = new Uint8Array(region.size);
    for (const h of position.red) start[region.at(h)!] = RED;
    const record = records[pattern.id];
    if (new Solver(region, goal, record.library.map(l => lemmaOf(problemById.get(l)!)!)).tryRedWins(start, BLUE, 100 * GOLDEN_NODES) !== true) {
        failures++;
        console.log(`creation: ${pattern.id}: Blue playing outside it first is not shown to let Red connect`);
    }
}
(Solver.prototype as unknown as { expand: typeof expand }).expand = expand;

// A 3rd row ladder stone, the cells below it, the 1st row cell behind and the next column: after
// any Blue move but the block and the cell under it, Red to move connects within these cells.
const ladder = [{ c: 0, r: 3 }, { c: 1, r: 2 }, { c: 2, r: 1 }, { c: 1, r: 1 }, { c: 1, r: 3 }, { c: 2, r: 2 }, { c: 3, r: 1 }];
const ladderSolver = new Solver(new Region(ladder, true), [[0, EDGE]], []);
for (let z = 3; z < ladder.length; z++) {
    const s = new Uint8Array(ladder.length);
    s[0] = RED;
    s[z] = BLUE;
    if (!minimax(ladderSolver, s, RED, new Map())) {
        failures++;
        console.log(`ladders: after Blue on ${JSON.stringify(ladder[z])}, a 3rd row ladder stone does not connect locally`);
    }
}

// Ladders up to 3 columns long into each proven escape, with random stones added: positions the chain
// finder joins with a ladder link are won by Red according to the minimax search.
const escapes = [...problemById.values()].map(escapeOf).filter(e => e !== null && library.some(p => p.id === e.pattern.id)) as Escape[];
const add = (h: Hex, k: number, v: Hex) => ({ c: h.c + k * v.c, r: h.r + k * v.r });
let laddered = 0;
for (const escape of escapes) {
    const { row, step, down } = escape.pattern.ladder!;
    const anchor = escape.pattern.red[0];
    for (let m = 0; m <= 3; m++) {
        const stone = add(anchor, m, step);
        const extra: Hex[] = [];
        for (let i = 1; i <= m; i++) for (let d = 0; d < row; d++) extra.push(add(add(anchor, i, step), d, down));
        for (let b = 1; b <= row - 2; b++) for (let d = 2; d < row; d++) extra.push(add(add(stone, b, step), d, down));
        const hexes = [...escape.region.hexes, ...extra.filter(h => escape.region.at(h) === undefined)];
        const region = new Region(hexes, true);
        const start = new Uint8Array(hexes.length);
        start.set(escape.arrivals[0].start);
        for (const h of [anchor, ...extra]) start[region.at(h)!] = EMPTY;
        start[region.at(stone)!] = RED;
        const solver = new Solver(region, [[region.at(stone)!, EDGE]], library);
        const empties = [...start.keys()].filter(i => start[i] === EMPTY);
        for (let trial = 0; trial < 12; trial++) {
            const s = start.slice();
            const order = [...empties].sort(() => random() - 0.5);
            for (const i of order.slice(0, Math.max(empties.length - MAX_EMPTY - 2, Math.floor(random() * 4)))) s[i] = random() < 0.4 ? RED : BLUE;
            if (solver.connected(s) || !solver.chain(s)?.links.some(link => link.pattern === escape.pattern.id)) continue;
            laddered++;
            if (!minimax(solver, s, BLUE, new Map())) {
                failures++;
                console.log(`ladders: ${escape.pattern.id}, ${m} columns ${s.join('')}: a ladder link joins a position Blue wins`);
            }
        }
    }
}
console.log(`ladders: ${laddered} positions joined by a ladder link`);

const turns = [...problemById.values()].map(turnOf).filter(t => t !== null) as Escape[];
for (const turn of turns) {
    turn.arrivals.forEach(({ start, goal }, k) => {
        const solver = new Solver(turn.region, goal, library.filter(p => !p.turn));
        solver.blueOnly.add(turn.region.at(PASS)!);
        if (!solver.redWins(start, BLUE)) {
            failures++;
            console.log(`turns: ${turn.pattern.id}, proof position ${k}: Blue wins`);
        }
    });
}
// A way back from P, on row 5, to Q's group: a red line on row 3 from a random column, with gaps,
// a stone L on row 5 joined to it or bridged, and random blue stones on rows 4 and 5.
let ways = 0;
{
    const width = 7;
    const region = new Region([5, 4, 3, 2, 1].flatMap(r => Array.from({ length: width }, (_, c) => ({ c, r }))), true);
    const at = (c: number, r: number) => region.at({ c, r })!;
    const [p, q] = [at(width - 1, 5), at(width - 2, 3)];
    const solver = new Solver(region, [[p, q]], [], false);
    for (let trial = 0; trial < 2000; trial++) {
        const s = new Uint8Array(region.size);
        for (let c = Math.floor(random() * 3); c < width; c++) if (random() < 0.85) s[at(c, 3)] = RED;
        for (const i of [p, q, at(0, 5), ...random() < 0.5 ? [at(0, 4), at(0, 3)] : []]) s[i] = RED;
        for (let c = 1; c < width - 1; c++) for (const r of [4, 5]) if (random() < 0.15) s[at(c, r)] = BLUE;
        const group = redGroups(region, s);
        const way = group[p] === group[q] ? null : wayBack(region, s, group, group[q], p, { c: -1, r: 0 }, { c: 1, r: -1 }, new Set());
        if (!way) continue;
        ways++;
        for (let i = 0; i < s.length; i++) if (s[i] === EMPTY && !way.includes(i)) s[i] = BLUE;
        if (!minimax(solver, s, BLUE, new Map())) {
            failures++;
            console.log(`turns: way back ${s.join('')}: Blue wins`);
        }
    }
}
console.log(`turns: ${turns.length} switchbacks, ${ways} ways back`);

/** A template's fingerprint: what the solver answers about it, and how many positions it reads. */
const fingerprint = (id: string, record: TemplateProofs) => {
    const { region, arrivals: [{ start, goal }], paths } = proofSetupOf(problemById.get(id)!);
    const patterns = record.library.map(l => lemmaOf(problemById.get(l)!)!);
    const solver = new Solver(region, goal, patterns);
    const valid = solver.tryRedWins(start, BLUE, GOLDEN_NODES);
    if (valid === undefined) return null;
    const validNodes = solver.nodes;
    const minimal = Object.keys(record.minimal).map(Number).filter(cell => !record.minimalIn?.[cell]).map(cell => {
        const without = withoutCell(start, cell, paths);
        const nodes = solver.nodes;
        const result = solver.tryRedWins(without, BLUE, GOLDEN_NODES);
        return [cell, result ?? null, solver.nodes - nodes, result === undefined ? null : hash(solver.proofOf(without, BLUE))];
    });
    // The known solver's chains, as the trainer shows them: after each Red move, and each Blue move.
    const known = new Solver(region, goal, patterns, false);
    const chains = [...start.keys()].filter(i => start[i] === EMPTY).map(i => {
        const s = start.slice();
        s[i] = RED;
        const red = known.chain(s);
        s[i] = BLUE;
        return [i, red, solver.blueChain(s)];
    });
    return { valid, nodes: validNodes, proof: hash(solver.proofOf(start, BLUE)), minimal, chains: hash(chains) };
};

const goldenStart = performance.now();
if (process.argv.includes('--update')) {
    const golden: Record<string, unknown> = {};
    for (const id of Object.keys(records).sort()) {
        const print = fingerprint(id, records[id]);
        if (print) golden[id] = print;
    }
    writeFileSync(GOLDEN, `{\n${Object.entries(golden).map(([id, print]) => `${JSON.stringify(id)}: ${JSON.stringify(print)}`).join(',\n')}\n}\n`);
    console.log(`golden: wrote ${Object.keys(golden).length} templates`);
} else {
    const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, unknown>;
    for (const [id, expected] of Object.entries(golden)) {
        const actual = fingerprint(id, records[id]);
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
            failures++;
            console.log(`golden: ${id} differs:\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`);
        }
    }
    console.log(`golden: ${Object.keys(golden).length} templates, ${Math.round((performance.now() - goldenStart) / 1000)} s`);
}
console.log(failures ? `${failures} FAILURES` : 'all passed');
process.exit(failures ? 1 : 0);
