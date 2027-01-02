import { expect, test } from 'vitest';
import { cardById } from './cards.js';
import { allPatterns } from './engine.js';
import { escapeOf } from './ladders.js';
import { BLUE, Solver } from './solver.js';

test('a switchback holds from each distance the player meets, also after the pushes the trainer takes as won', { timeout: 60000 }, () => {
    const { region, distances } = escapeOf(cardById.get('switchback-template-2-to-4-2')!)!;
    expect(distances).toHaveLength(4);
    for (const { start, goal, pushed } of distances!) for (const state of [start, ...pushed!]) {
        expect(new Solver(region, goal, allPatterns()).tryRedWins(state, BLUE, 5000)).toBe(true);
    }
});
