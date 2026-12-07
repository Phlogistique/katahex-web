/*
 * Writes src/templates/data/proved.json: the catalogue's templates the solver proves within the
 * trainer's budget, with Blue to move. Only those get a defence exercise. Diagrams with more empty
 * cells than MAX_EMPTY are skipped: every position there takes the solver too long. Run from ui/:
 *   npx esbuild scripts/prove-catalogue.ts --bundle --platform=node --outfile=/tmp/prove.cjs && node /tmp/prove.cjs
 */
import { writeFileSync } from 'fs';
import catalogue from '../src/templates/data/catalogue.json';
import { cardOf, CARDS, type Entry } from '../src/templates/cards.js';
import { BUDGET, setupOf } from '../src/templates/engine.js';
import { BLUE, EMPTY, Solver } from '../src/templates/solver.js';
import { patternOf, positionFromHexboard } from '../src/templates/template.js';

const library = CARDS.filter(card => card.kind === 'template')
    .map(card => patternOf(card.id, positionFromHexboard(card.hexboard)));
const MAX_EMPTY = 40;
const proved: string[] = [];
for (const entry of catalogue as Entry[]) {
    const card = cardOf(entry, () => true);
    if (card?.kind !== 'template' && card?.kind !== 'pivot') continue;
    const { region, start, goal } = setupOf(card);
    const empty = start.filter(colour => colour === EMPTY).length;
    if (empty > MAX_EMPTY) continue;
    const begin = performance.now();
    const result = new Solver(region, goal, library).tryRedWins(start, BLUE, BUDGET);
    console.log(entry.id, result, empty, `${Math.round(performance.now() - begin)} ms`);
    if (result) proved.push(entry.id);
}
writeFileSync('src/templates/data/proved.json', `${JSON.stringify(proved, null, 1)}\n`);
