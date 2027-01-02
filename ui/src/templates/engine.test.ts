/*
 * The trainer's judging against a plain minimax search that knows only the board graph: no
 * templates, no static rules. Small template cards only, with stones added at random (seeded).
 */
import { expect, test } from 'vitest';
import { CARDS } from './cards.js';
import { CardEngine, setupOf } from './engine.js';
import { cutHolds, joined } from './reference.js';
import { BLUE, type Colour, EDGE, EMPTY, emptyCells, type Goal, opponent, RED, type Region, withStone } from './solver.js';

const MAX_EMPTY = 10;
/** Each test below takes about 10 s. */
const SLOW = { timeout: 120000 };

const minimax = (region: Region, goal: Goal, s: Uint8Array, toMove: Colour, memo = new Map<string, boolean>()): boolean => {
    const key = s.join('') + toMove;
    let result = memo.get(key);
    if (result !== undefined) return result;
    if (joined(region, goal, s.map(c => c === EMPTY ? BLUE : c))) result = true;
    else if (!joined(region, goal, s.map(c => c === EMPTY ? RED : c))) result = false;
    else {
        result = toMove === BLUE;
        for (let i = 0; i < s.length && result === (toMove === BLUE); i++) {
            if (s[i] !== EMPTY) continue;
            s[i] = toMove;
            result = minimax(region, goal, s, opponent(toMove), memo);
            s[i] = EMPTY;
        }
    }
    memo.set(key, result);
    return result;
};

const random = (() => {
    let seed = 1;
    return () => {
        seed = seed + 0x6d2b79f5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
})();

const all = CARDS.map(card => card.id);
/** Small template and pivot cards whose goal is plain terminals, with random positions from each. */
const cases = CARDS.filter(card => card.kind === 'template' || card.kind === 'pivot').flatMap(card => {
    const { start, goal } = setupOf(card);
    const empties = emptyCells(start);
    if (empties.length > MAX_EMPTY + 4 || goal.flat().some(t => t < EDGE)) return [];
    const engine = new CardEngine(card, all);
    engine.fluent = new Set(['direct', 'bridge']);
    return Array.from({ length: 4 }, () => {
        const s = start.slice();
        const extra = Math.max(empties.length - MAX_EMPTY, Math.floor(random() * 4));
        for (const i of [...empties].sort(() => random() - 0.5).slice(0, extra)) s[i] = random() < 0.5 ? RED : BLUE;
        return { card: card.id, engine, s };
    });
});

test('there are cases', () => expect(cases.length).toBeGreaterThan(50));

test('redAnswers are the winning moves', SLOW, () => {
    for (const { card, engine, s } of cases) {
        const { region, goal } = engine.setup;
        const { wins, unknown } = engine.redAnswers(s);
        if (unknown.length) continue;
        const expected = [...s.keys()].filter(i => s[i] === EMPTY && minimax(region, goal, Object.assign(s.slice(), { [i]: RED }), BLUE));
        expect(wins, `${card} ${s.join('')}`).toEqual(expected);
    }
});

test('an inferior move does no better than the cell named instead, and a dead cell does not matter', SLOW, () => {
    for (const { card, engine, s } of cases) {
        const { region, goal } = engine.setup;
        const after = (i: number, colour: Colour) => minimax(region, goal, Object.assign(s.slice(), { [i]: colour }), BLUE);
        for (const move of s.keys()) {
            if (s[move] !== EMPTY || goal.flat().includes(move)) continue;
            const better = engine.inferior(s, move);
            if (better === 'dead') expect(after(move, RED), `${card} ${s.join('')} ${move}`).toBe(after(move, BLUE));
            else if (better !== null && after(move, RED)) expect(after(better, RED), `${card} ${s.join('')} ${move}`).toBe(true);
        }
    }
});

test('a line the known templates settle is won', SLOW, () => {
    for (const { card, engine, s } of cases) {
        const known = engine.knownStatus(s);
        if (known.chain || known.fork || known.split) {
            expect(minimax(engine.setup.region, engine.setup.goal, s.slice(), BLUE), `${card} ${s.join('')}`).toBe(true);
        }
    }
});

test('on a symmetric template, Blue keeps a move whose mirror image a settled part takes away', SLOW, () => {
    const symmetric = CARDS.filter(card => card.kind === 'template').map(card => new CardEngine(card, []))
        .filter(engine => engine.symmetries(engine.setup.start).length > 1);
    expect(symmetric.length).toBeGreaterThan(10);
    for (const engine of symmetric) {
        const { start } = engine.setup, alive = start.slice();
        engine.full.fillDead(alive);
        for (const i of emptyCells(alive)) expect(engine.blueMoves(start, [i]), engine.card.id).toEqual([i]);
    }
    const overlap = new CardEngine(CARDS.find(({ id }) => id === 'overlap-edge-template-ii')!, all);
    expect(overlap.intrusions()).not.toEqual([]);
});

test('Red answers a Blue move in a settled part inside it', SLOW, () => {
    let several = 0;
    for (const { card, engine, s } of cases.filter((_, k) => k % 4 === 0)) for (const b of emptyCells(s)) for (const r of emptyCells(s)) {
        if (b === r) continue;
        const after = Object.assign(s.slice(), { [b]: BLUE, [r]: RED });
        const parts = engine.settledParts(after);
        if (parts.length > 1) several++;
        const wins = (...moves: number[][]) => minimax(engine.setup.region, engine.setup.goal, moves.reduce((t, [i, colour]) => Object.assign(t, { [i]: colour }), after.slice()), BLUE);
        for (const { carrier } of parts) for (const blue of carrier) {
            expect(carrier.some(red => red !== blue && wins([blue, BLUE], [red, RED])), `${card} ${after.join('')} ${blue}`).toBe(true);
        }
    }
    expect(several).toBeGreaterThan(20);
});

test.each(['ziggurat', 'king-a5-10', 'ladder-creation-template-4th-row-c'])('in %s, Blue\'s cut holds whichever cell of each pair Red takes', SLOW, id => {
    const engine = new CardEngine(CARDS.find(card => card.id === id)!, []);
    const { region, goal, start } = engine.setup;
    const intrusions = engine.intrusions().map(i => withStone(start, i, BLUE));
    const losing = intrusions.flatMap(s => emptyCells(s).map(i => withStone(s, i, RED))).filter(s => engine.redWins(s, BLUE) === false);
    expect(losing.length).toBeGreaterThan(0);
    for (const after of losing) {
        const { moves, pairs } = engine.blueCut(after)!;
        const cells = [...moves, ...pairs.flat()];
        expect(new Set(cells).size).toBe(cells.length);
        expect(cells.every(i => after[i] === EMPTY)).toBe(true);
        expect(cutHolds(region, goal, after, { moves, pairs })).toBe(true);
    }
});

test('Blue\'s cut never lets Red reach a ladder on the way', SLOW, () => {
    const engine = new CardEngine(CARDS.find(card => card.id === 'ladder-creation-template-6th-row-d')!, [], { arrival: 1 });
    const after = Uint8Array.from('100001000102000000000', Number);
    expect(cutHolds(engine.setup.region, engine.setup.goal, after, engine.blueCut(after)!)).toBe(true);
});

test('a red group plays the edge only once the card that explains it is known', () => {
    const connects = (known: string[]) => {
        const engine = new CardEngine(CARDS.find(card => card.id === 'interior-ziggurat')!, known);
        return engine.knownStatus(engine.setup.start).chain !== null;
    };
    expect(connects(['bridge', 'ziggurat'])).toBe(false);
    expect(connects(['bridge', 'ziggurat', 'own-edge'])).toBe(true);
});
