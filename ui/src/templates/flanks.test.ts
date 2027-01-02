import { expect, test } from 'vitest';
import { cardById } from './cards.js';
import { allPatterns, CardEngine, setupOf } from './engine.js';
import { RUNS, withRun } from './flanks.js';
import { BLUE, Solver } from './solver.js';

const card = cardById.get('capped-flank-long')!;

// Every 13th run: each of the eight shapes once, each turned differently.
test('a ladder along red stones connects, whatever its pieces, and the player has to answer Blue', { timeout: 60000 }, () => {
    for (const run of RUNS.filter((_, k) => k % 13 === 0)) {
        const engine = new CardEngine(withRun(card, run), ['bridge', ...card.prerequisites]);
        expect(engine.redWins(engine.setup.start, BLUE), run).toBe(true);
        const { region: { nbrs }, goal: [[ladder, floor]] } = engine.setup;
        expect(engine.intrusions(), run).toContain(nbrs[ladder].find(i => nbrs[floor].includes(i)));
    }
    const [pattern] = allPatterns().filter(p => p.kind === 'run');
    for (const run of RUNS) {
        const { region, start, goal } = setupOf(withRun(card, run));
        expect(new Solver(region, goal, [pattern], false).chain(start), run).not.toBeNull();
    }
});
