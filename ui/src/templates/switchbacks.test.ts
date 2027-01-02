import { expect, test } from 'vitest';
import { cardById } from './cards.js';
import { allPatterns, CardEngine } from './engine.js';
import { withRun } from './flanks.js';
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
