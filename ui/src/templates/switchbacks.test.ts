import { expect, test } from 'vitest';
import { cardById, CARDS } from './cards.js';
import { allPatterns, CardEngine } from './engine.js';
import { escapeOf, switchbackRuns, withSwitchbackRun } from './ladders.js';
import { BLUE, EDGE, emptyCells, RED, Region, Solver, withStone } from './solver.js';

test('a switchback holds from each distance the player meets, also after the pushes the trainer takes as won', { timeout: 60000 }, () => {
    const { region, distances } = escapeOf(cardById.get('switchback-template-2-to-4-2')!)!;
    expect(distances).toHaveLength(4);
    for (const { start, goal, pushed } of distances!) for (const state of [start, ...pushed!]) {
        expect(new Solver(region, goal, allPatterns()).tryRedWins(state, BLUE, 5000)).toBe(true);
    }
});

// The closest distance, with each cap.
test('a switchback below a red cap connects the ladder to the edge', { timeout: 60000 }, () => {
    for (const card of CARDS) {
        for (const run of switchbackRuns(card).slice(0, 2)) {
            const engine = new CardEngine(withSwitchbackRun(card, run), []);
            expect(engine.redWins(engine.setup.start, BLUE), `${card.id} ${run}`).toBe(true);
        }
    }
});

test('an answer keeps a switchback when it connects the ladder to the edge with a red stone above it', { timeout: 60000 }, () => {
    for (const id of ['switchback-template-2-to-4-2', 'switchback-template-3-to-5-4']) {
        const card = cardById.get(id)!;
        const { region, start, goal } = new CardEngine(card, []).setup;
        const stone = region.hexes[goal[0][0]];
        const capped = new Region([...region.hexes, { c: stone.c - 1, r: stone.r + 1 }], true);
        const run = new Solver(capped, [[goal[0][0], EDGE]], allPatterns());
        const turn = new Solver(region, goal, allPatterns());
        for (const block of emptyCells(start)) for (const answer of emptyCells(start).filter(i => i !== block)) {
            const state = withStone(withStone(start, block, BLUE), answer, RED);
            expect(turn.tryRedWins(state, BLUE, 5000), `${id} ${block} ${answer}`).toBe(run.tryRedWins(Uint8Array.of(...state, RED), BLUE, 5000));
        }
    }
});
