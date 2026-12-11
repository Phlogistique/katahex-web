/*
 * Checks every stored pivot (pivoting and switchback templates) against Demer and Selinger's
 * pivoting and sente pivoting (scripts/pivots.ts). Run from ui/:
 *   npm run script check-pivots -- [id...]
 */
import { cardById, problemById } from '../src/templates/cards.js';
import { setupOf } from '../src/templates/engine.js';
import { PivotChecker } from './pivots.js';
import { libraryOf, readProofs } from './proofs.js';

const ids = process.argv.slice(2);
for (const [id, record] of Object.entries(readProofs())) {
    const card = cardById.get(id) ?? problemById.get(id)!;
    if (card.kind !== 'pivot' || ids.length && !ids.includes(id)) continue;
    const { region, start, goal } = setupOf(card);
    const [[a], [b]] = goal;
    const checker = new PivotChecker(region, a, b, libraryOf(record));
    const result = (sente: boolean) => {
        const t0 = Date.now();
        const verdict = checker.check(start, sente);
        return `${verdict === undefined ? 'undecided' : verdict} (${checker.settled} positions, ${((Date.now() - t0) / 1000).toFixed(1)} s)`;
    };
    console.log(`${id}: sente ${result(true)}`);
    console.log(`${id}: pivoting ${result(false)}`);
}
