/*
 * Writes src/templates/data/proved.json: the catalogue's templates the solver proves within the
 * trainer's budget, with Blue to move. Only those get a defence exercise. Diagrams with more empty
 * cells than MAX_EMPTY are skipped: every position there takes the solver too long. Run from ui/:
 *   npx esbuild scripts/prove-catalogue.ts --bundle --platform=node --outfile=/tmp/prove.cjs && node /tmp/prove.cjs
 *
 * Templates are proved from the smallest up, each with the written templates and the proven
 * templates of fewer cells: a template that fits inside another is smaller, so no proof relies
 * on itself, even through two entries of the same diagram.
 */
import { writeFileSync } from 'fs';
import catalogue from '../src/templates/data/catalogue.json';
import { type Card, cardOf, CARDS, type Entry, sameDiagram } from '../src/templates/cards.js';
import { BUDGET, setupOf } from '../src/templates/engine.js';
import { BLUE, EMPTY, type Pattern, Solver } from '../src/templates/solver.js';
import { patternOf, positionFromHexboard } from '../src/templates/template.js';

const MAX_EMPTY = 40;
const entries = catalogue as Entry[];
const fromCatalogue = new Set(entries.map(entry => entry.id));
const lemma = (card: Card): Pattern | null => {
    const position = positionFromHexboard(card.hexboard);
    return card.kind === 'template' && !position.anyOf ? patternOf(card.id, position) : null;
};
const writtenCards = CARDS.filter(card => !fromCatalogue.has(card.id));
const written = writtenCards.map(lemma).filter(p => p !== null);
// Entries that repeat a written card are not cards of their own.
const candidates = entries.map(entry => cardOf(entry, () => true))
    .filter((card): card is Card => (card?.kind === 'template' || card?.kind === 'pivot')
        && !writtenCards.some(w => w.id === card.id || sameDiagram(w.hexboard, card.hexboard)))
    .map(card => ({ card, size: setupOf(card).region.size }))
    .sort((a, b) => a.size - b.size);

const proved = new Set<string>();
const lemmas: { size: number; pattern: Pattern }[] = [];
for (const { card, size } of candidates) {
    const { region, start, goal } = setupOf(card);
    const empty = start.filter(colour => colour === EMPTY).length;
    if (empty > MAX_EMPTY) continue;
    const library = [...written, ...lemmas.filter(l => l.size < size).map(l => l.pattern)];
    const begin = performance.now();
    const result = new Solver(region, goal, library).tryRedWins(start, BLUE, BUDGET);
    console.log(card.id, result, empty, `${Math.round(performance.now() - begin)} ms`);
    if (!result) continue;
    proved.add(card.id);
    const pattern = lemma(card);
    if (pattern) lemmas.push({ size, pattern });
}
const list = entries.map(entry => entry.id).filter(id => proved.has(id));
writeFileSync('src/templates/data/proved.json', `${JSON.stringify(list, null, 1)}\n`);
