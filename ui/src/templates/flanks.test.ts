import { expect, test } from 'vitest';
import { cardById } from './cards.js';
import { CardEngine } from './engine.js';
import { randomRun, withRun } from './flanks.js';
import { BLUE } from './solver.js';

const card = cardById.get('capped-flank-long')!;
const floors = ['F1 F1', 'F1 F2', 'F2 F1', 'F2 F2'];

test('a ladder along red stones connects, whatever its pieces, and the player has to answer Blue', { timeout: 60000 }, () => {
    for (const run of [...floors.flatMap((floor, k) => [`${floor} C1 ${k}`, `${floor} C2 ${11 - k}`]), ...Array.from({ length: 5 }, randomRun)]) {
        const engine = new CardEngine(withRun(card, run), ['bridge', ...card.prerequisites]);
        expect(engine.redWins(engine.setup.start, BLUE), run).toBe(true);
        const { region: { nbrs }, goal: [[ladder, floor]] } = engine.setup;
        expect(engine.intrusions(), run).toContain(nbrs[ladder].find(i => nbrs[floor].includes(i)));
    }
});
