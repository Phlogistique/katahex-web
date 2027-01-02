/*
 * Tests the solver. Run from ui/:
 *   npm run script test-solver
 *
 * - Exhaustive: on small positions (catalogue diagrams with random stones added), redWins agrees
 *   with a plain minimax search that knows no templates.
 * - Links: positions where the chain finder joins the terminals with a pivot are won by Red
 *   according to the minimax search. The exhaustive test alone meets too few of them.
 * - Switchbacks: each holds without the cells its link leaves to the ladder back.
 * - Ladders: positions joined by a ladder link into a proven escape are won by Red according to
 *   the minimax search. The same for ladders along red stones.
 * - Golden: on the stored templates small enough to solve quickly, the solver gives the same
 *   results, the same number of positions searched and the same proofs as when
 *   scripts/solver-golden.json was written. A change that only makes the solver faster keeps
 *   them; a change to what it knows does not, and then `npm run script test-solver -- --update`
 *   rewrites the file, once the exhaustive test and check-proofs.ts pass.
 */
import { readFileSync, writeFileSync } from 'fs';
import catalogue from '../src/templates/data/catalogue.json';
import { type Card, cardOf, CARDS, type Entry, problemById } from '../src/templates/cards.js';
import { allPatterns, proofSetupOf, setupOf, type TemplateProofs, withoutCell } from '../src/templates/engine.js';
import { add, type Hex } from '../src/templates/geometry.js';
import { RUNS, withRun } from '../src/templates/flanks.js';
import { type Escape, escapeOf } from '../src/templates/ladders.js';
import { BLUE, type Colour, EDGE, EMPTY, emptyCells, opponent, type Pattern, RED, Region, Solver, withStone } from '../src/templates/solver.js';
import { libraryOf, readProofs } from './proofs.js';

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
 * joined by templates counts as a ladder (see "Ladder creation templates" in the README). Here that
 * is: an alternative with clear cells is reached once its stones are red, none of its clear cells
 * is Blue's, and Red joins its stones with Blue to move even if Blue owns its empty clear cells.
 * Without `ladders`, the stones must touch instead.
 */
const minimax = (solver: Solver, s: Uint8Array, toMove: Colour, memo: Map<string, boolean>, ladders = true): boolean => {
    if (solver.connected(s) || (ladders && joined(solver, s))) return true;
    if (solver.cut(s)) return false;
    const key = s.join('') + toMove;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let result = toMove !== RED;
    for (let i = 0; i < s.length; i++) {
        if (s[i] !== EMPTY) continue;
        s[i] = toMove;
        const redWins = minimax(solver, s, opponent(toMove), memo, ladders);
        s[i] = EMPTY;
        if (redWins === (toMove === RED)) {
            result = redWins;
            break;
        }
    }
    memo.set(key, result);
    return result;
};

/** By solver: its goal's alternatives with clear cells, each with a solver for joining its stones. */
const ladderJoins = new Map<Solver, { nodes: number[]; clear: number[]; join: Solver; memo: Map<string, boolean> }[]>();
const joined = (solver: Solver, s: Uint8Array): boolean => {
    if (!ladderJoins.has(solver)) {
        ladderJoins.set(solver, solver.goal.filter(terminals => terminals.some(t => t < EDGE)).map(terminals => {
            const nodes = terminals.filter(t => t >= EDGE);
            const clear = terminals.filter(t => t < EDGE).map(t => -2 - t);
            return { nodes, clear, join: new Solver(solver.region, [nodes], [], false), memo: new Map() };
        }));
    }
    return ladderJoins.get(solver)!.some(({ nodes, clear, join, memo }) => {
        if (nodes.some(i => i !== EDGE && s[i] !== RED) || clear.some(i => s[i] === BLUE)) return false;
        const t = s.slice();
        for (const i of clear) if (t[i] === EMPTY) t[i] = BLUE;
        return minimax(join, t, BLUE, memo);
    });
};

const library: Pattern[] = allPatterns();
const isProblem = (card: Card | null): card is Card => !!card && ['template', 'pivot', 'puzzle'].includes(card.kind);
const diagrams = [...CARDS, ...(catalogue as Entry[]).map(entry => cardOf(entry, () => true))].filter(isProblem);

let failures = 0;
let checked = 0;
let missed = 0;
const exhaustiveStart = performance.now();
for (const card of diagrams) {
    const { region, start, goal } = setupOf(card);
    const empties = emptyCells(start);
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
            if (actual === expected) continue;
            // The solver sees a ladder stone joined only by its templates: it may miss a ladder joined
            // otherwise, but not one whose stones touch.
            if (!actual && !minimax(solver, s.slice(), toMove, new Map(), false)) {
                missed++;
                console.log(`exhaustive: ${card.id} ${s.join('')} ${toMove === RED ? 'Red' : 'Blue'} to move: the solver misses a ladder`);
            } else {
                failures++;
                console.log(`exhaustive: ${card.id} ${s.join('')} ${toMove === RED ? 'Red' : 'Blue'} to move: solver says ${actual}, minimax ${expected}`);
            }
        }
    }
}
console.log(`exhaustive: ${checked} positions, ${missed} missed ladders, ${Math.round((performance.now() - exhaustiveStart) / 1000)} s`);

const pivots = new Set(library.filter(p => p.kind === 'pivot').map(p => p.id));
let linked = 0;
for (const card of diagrams) {
    const { region, start, goal } = setupOf(card);
    const empties = emptyCells(start);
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
            console.log(`links: ${card.id} ${s.join('')}: a pivot link joins a position Blue wins`);
        }
    }
}
console.log(`links: ${linked} positions joined by a pivot`);

// A switchback's link leaves the two cells between the ladder stone and B to the ladder back: it holds with both Blue's.
for (const escape of [...problemById.values()].map(escapeOf).filter(e => e?.pivot)) {
    const { pattern: { id }, region, arrivals } = escape!;
    arrivals.forEach(({ start, goal: [[stone], [b, ...rest]] }, n) => {
        const s = start.slice();
        for (const gap of rest.filter(t => t < EDGE)) s[-2 - gap] = BLUE;
        if (!new Solver(region, [[stone, EDGE], [b, EDGE]], library).redWins(s, BLUE)) {
            failures++;
            console.log(`switchbacks: ${id}, ladder ${n}: Red needs a cell between the ladder stone and B`);
        }
    });
}

// Ladders up to 3 columns long into each proven escape, with random stones added: positions the chain
// finder joins with a ladder link are won by Red according to the minimax search.
const escapes = [...problemById.values()].map(escapeOf).filter(e => e !== null && !e.pivot && library.some(p => p.id === e.pattern.id)) as Escape[];
let laddered = 0;
for (const escape of escapes) {
    const { row, step, down } = escape.pattern.ladder;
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
        const empties = emptyCells(start);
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

// The same from the arrowed cell of a ladder creation template, 0 to 2 columns before the escape.
let created = 0;
for (const escape of escapes) for (const creation of library) {
    if (creation.kind !== 'creation') continue;
    const { row, step, down } = escape.pattern.ladder;
    const anchor = escape.pattern.red[0];
    for (const ladder of creation.ladders.filter(l => l.row === row && l.step.c === step.c && l.step.r === step.r)) for (let m = 0; m <= 2; m++) {
        const at = add(anchor, m, step);
        const move = (h: Hex) => ({ c: h.c + at.c - ladder.stone.c, r: h.r + at.r - ladder.stone.r });
        const red = [...creation.red, ...creation.helpers ?? []].map(move);
        const empty = [...creation.carrier.map(move), ...Array.from({ length: m * row }, (_, k) => add(add(anchor, Math.floor(k / row), step), k % row, down))];
        for (let b = 1; b <= row - 2; b++) for (let d = 2; d < row; d++) empty.push(add(add(at, b, step), d, down));
        const hexes = [...escape.region.hexes, ...[...red, ...empty].filter(h => escape.region.at(h) === undefined)];
        const region = new Region([...new Map(hexes.map(h => [`${h.c},${h.r}`, h])).values()], true);
        const start = new Uint8Array(region.size);
        start.set(escape.arrivals[0].start);
        start[region.at(anchor)!] = EMPTY;
        if ([...red, ...empty].some(h => start[region.at(h)!] !== EMPTY)) continue;
        for (const h of red) start[region.at(h)!] = RED;
        const solver = new Solver(region, [[...creation.red.map(h => region.at(move(h))!), EDGE]], library);
        const empties = [...start.keys()].filter(i => start[i] === EMPTY);
        for (let trial = 0; trial < 6; trial++) {
            const s = start.slice();
            const order = [...empties].sort(() => random() - 0.5);
            for (const i of order.slice(0, Math.max(empties.length - MAX_EMPTY - 2, Math.floor(random() * 4)))) s[i] = random() < 0.4 ? RED : BLUE;
            if (solver.connected(s) || !solver.chain(s)?.links.some(link => link.creation === creation.id)) continue;
            created++;
            if (!minimax(solver, s, BLUE, new Map())) {
                failures++;
                console.log(`ladders: ${creation.id} into ${escape.pattern.id}, ${m} columns ${s.join('')}: a creation link joins a position Blue wins`);
            }
        }
    }
}
console.log(`ladders: ${created} positions joined by a ladder from a creation template`);

// Ladders along red stones, with random stones added.
const runCard = CARDS.find(card => card.kind === 'run')!;
let runs = 0;
for (const run of RUNS) {
    const { region, start, goal } = setupOf(withRun(runCard, run));
    const solver = new Solver(region, goal, library.filter(p => p.kind === 'run'), false);
    for (let trial = 0; trial < 20; trial++) {
        const s = start.slice();
        for (const i of emptyCells(start).sort(() => random() - 0.5).slice(0, 1 + Math.floor(random() * 4))) s[i] = random() < 0.6 ? RED : BLUE;
        if (solver.connected(s) || !solver.chain(s)) continue;
        runs++;
        if (!minimax(solver, s, BLUE, new Map())) {
            failures++;
            console.log(`runs: ${run} ${s.join('')}: a run link joins a position Blue wins`);
        }
    }
}
console.log(`runs: ${runs} positions joined by a ladder along red stones`);

// The engine replaces a lemma by a more general one in the shared list: a solver that already
// placed the old list sees the new one.
const strip = new Region([{ c: 0, r: 3 }, { c: 1, r: 3 }, { c: 2, r: 3 }, { c: 1, r: 4 }], false);
const lemmaSolver = new Solver(strip, [[0, 2]], [], false);
const bridged = new Uint8Array([RED, EMPTY, RED, EMPTY]);
lemmaSolver.lemmas = [{ id: 'elsewhere', kind: 'template', red: [{ c: 9, r: 9 }, { c: 9, r: 10 }], carrier: [], edge: false }];
lemmaSolver.chain(bridged);
lemmaSolver.lemmas.splice(0, 1, { id: 'bridge', kind: 'template', red: [{ c: 0, r: 3 }, { c: 2, r: 3 }], carrier: [{ c: 1, r: 3 }, { c: 1, r: 4 }], edge: false });
if (!lemmaSolver.chain(bridged)) {
    failures++;
    console.log('lemmas: a solver does not use a lemma that replaced another');
}

/** A template's fingerprint: what the solver answers about it, and how many positions it reads. */
const fingerprint = (id: string, record: TemplateProofs) => {
    const { region, arrivals: [{ start, goal }], paths } = proofSetupOf(problemById.get(id)!);
    const patterns = libraryOf(record);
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
    // The known solver's chains, after each Red move, and each Blue move: what the rules
    // join through which cells, without the details links carry for the static wins.
    const known = new Solver(region, goal, patterns, false);
    const redChain = (s: Uint8Array) => {
        const chain = known.chain(s);
        return chain && { carrier: chain.carrier, links: chain.links.map(({ pattern, carrier, threats, creation }) => ({ pattern, carrier, threats, creation })) };
    };
    const chains = emptyCells(start).map(i => [i, redChain(withStone(start, i, RED)), solver.blueChain(withStone(start, i, BLUE))]);
    return { valid, nodes: validNodes, proof: hash(solver.proofOf(start, BLUE)), minimal, chains: hash(chains) };
};

const goldenStart = performance.now();
const records = readProofs();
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
