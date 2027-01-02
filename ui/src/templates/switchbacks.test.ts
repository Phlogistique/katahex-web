import { expect, test } from 'vitest';
import { cardById, CARDS } from './cards.js';
import { allPatterns, CardEngine } from './engine.js';
import { escapeOf, switchbackRuns, withSwitchbackRun } from './ladders.js';
import { BLUE, Solver } from './solver.js';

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
        const escape = escapeOf(card);
        for (const run of escape?.distances ? switchbackRuns(escape).slice(0, 2) : []) {
            const engine = new CardEngine(withSwitchbackRun(card, run), []);
            expect(engine.redWins(engine.setup.start, BLUE), `${card.id} ${run}`).toBe(true);
        }
    }
});
