import { expect, test } from 'vitest';
import { cardById, cardOf, CARDS, type Entry } from './cards.js';
import catalogue from './data/catalogue.json';
import { allPatterns, CardEngine, settles, setupOf } from './engine.js';
import { blockOf, withRun } from './flanks.js';
import { escapeOf, ladderRuns } from './ladders.js';
import { BLUE, EDGE, emptyCells, RED, Region, Solver, withStone } from './solver.js';

test('a switchback holds from each distance the player meets, also after the pushes the trainer takes as won', { timeout: 60000 }, () => {
    const { region, distances } = escapeOf(cardById.get('switchback-template-2-to-4-2')!)!;
    expect(distances).toHaveLength(4);
    for (const { start, goal, pushed } of distances!) for (const state of [start, ...pushed!]) {
        expect(new Solver(region, goal, allPatterns()).tryRedWins(state, BLUE, 5000)).toBe(true);
    }
});

// Quick cards: some others take seconds for each run.
const QUICK = ['switchback-template-2-to-4-2', 'switchback-template-3-to-5-4'].map(id => cardById.get(id)!);

test('a ladder turned back connects to the edge if a red stone stops it there', { timeout: 60000 }, () => {
    for (const card of [...QUICK, cardById.get('foldback-5-to-3')!]) for (const run of ladderRuns(card).slice(0, 2)) {
        const engine = new CardEngine(withRun(card, run), []);
        expect(engine.redWins(engine.setup.start, BLUE), `${card.id} ${run}`).toBe(true);
    }
});

test('a switchback\'s run is one line: two more answers, a push and one on the way back, for each column', { timeout: 60000 }, () => {
    const card = cardById.get('switchback-template-2-to-4-2')!;
    const known = CARDS.slice(0, CARDS.indexOf(card)).map(({ id }) => id);
    const answers = ['0 1', '1 1', '2 1'].map(run => {
        const engine = new CardEngine(withRun(card, run), known);
        engine.fluent = new Set(['direct', 'bridge', 'edge-ii']);
        let state = withStone(engine.setup.start, blockOf(engine.setup, true), BLUE);
        for (let count = 1; ; count++) {
            const [answer] = engine.redAnswers(state).wins;
            state = withStone(state, answer, RED);
            const known = engine.knownStatus(state);
            if (settles(known)) return count;
            const settled = engine.settledParts(state).flatMap(part => part.carrier);
            state = withStone(state, engine.hardest(state, known.mustplay.filter(i => !settled.includes(i)), answer), BLUE);
        }
    });
    expect(answers).toEqual([3, 5, 7]);
});

test('an answer keeps a switchback when it connects the ladder to the edge with a red stone above it', { timeout: 60000 }, () => {
    for (const card of QUICK) {
        const { region, start, goal } = new CardEngine(card, []).setup;
        const stone = region.hexes[goal[0][0]];
        const capped = new Region([...region.hexes, { c: stone.c - 1, r: stone.r + 1 }], true);
        const run = new Solver(capped, [[goal[0][0], EDGE]], allPatterns());
        const turn = new Solver(region, goal, allPatterns());
        for (const block of emptyCells(start)) for (const answer of emptyCells(start).filter(i => i !== block)) {
            const state = withStone(withStone(start, block, BLUE), answer, RED);
            expect(turn.tryRedWins(state, BLUE, 5000), `${card.id} ${block} ${answer}`).toBe(run.tryRedWins(Uint8Array.of(...state, RED), BLUE, 5000));
        }
    }
});

test('a switchback joins a stone to the edge only if the stone connects with the ladder and with the ladder back', { timeout: 60000 }, () => {
    // A is e1, and B, on i1, turns the ladder back.
    const card = cardOf((catalogue as Entry[]).find(({ id }) => id === 'two-stones-on-the-fifth-row')!, () => true)!;
    const { region, start, goal } = setupOf(card);
    const solver = new Solver(region, goal, allPatterns().filter(({ id }) => id !== card.id));
    expect(solver.tryRedWins(start, BLUE, 1500)).toBe(true);
    const after = (red: [number, number][], blue: [number, number][]) => {
        const s = start.slice();
        for (const [c, r] of red) s[region.at({ c, r })!] = RED;
        for (const [c, r] of blue) s[region.at({ c, r })!] = BLUE;
        return s;
    };
    // Blue d2, Red d3, Blue e2: the ladder back from d3 would reach A, but Blue has cut A from d3.
    const cutFromLadder = after([[7, 3]], [[6, 4], [7, 4]]);
    // A is joined to the ladder stone, e4, but Blue can cut the ladder back off.
    const cutFromB = after([[6, 4], [7, 3], [8, 2]], [[7, 4], [7, 5], [6, 3], [7, 2], [8, 1]]);
    for (const s of [cutFromLadder, cutFromB]) {
        expect(solver.chain(s)).toBeNull();
        expect(solver.tryRedWins(s, BLUE, 1500)).toBe(false);
    }
});
