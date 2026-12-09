/*
 * Checks every stored pivot (pivoting and switchback templates) against Demer and Selinger's
 * pivoting and sente pivoting (src/templates/pivots.ts). Run from ui/:
 *   npx esbuild scripts/check-pivots.ts --bundle --platform=node --outfile=/tmp/pivots.cjs && node /tmp/pivots.cjs [id...]
 */
import { cardById, problemById } from '../src/templates/cards.js';
import { lemmaOf, setupOf } from '../src/templates/engine.js';
import { PivotChecker } from '../src/templates/pivots.js';
import { readProofs } from './proofs.js';

const ids = process.argv.slice(2);
for (const [id, record] of Object.entries(readProofs())) {
    const card = cardById.get(id) ?? problemById.get(id)!;
    if (card.kind !== 'pivot' || ids.length && !ids.includes(id)) continue;
    const { region, start, goal } = setupOf(card);
    const [[a], [b]] = goal;
    const checker = new PivotChecker(region, a, b, record.library.map(l => lemmaOf(problemById.get(l)!)!));
    const result = (sente: boolean) => {
        const t0 = Date.now();
        const verdict = checker.check(start, sente);
        return `${verdict === undefined ? 'undecided' : verdict} (${checker.settled} positions, ${((Date.now() - t0) / 1000).toFixed(1)} s)`;
    };
    console.log(`${id}: sente ${result(true)}`);
    console.log(`${id}: pivoting ${result(false)}`);
}
