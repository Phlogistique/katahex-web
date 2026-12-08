/*
 * Proves every template, written or from the catalogue, and stores the proofs:
 *   - src/templates/data/proved.json: the catalogue's templates the solver proves within the
 *     trainer's budget, with Blue to move. Only those get a defence exercise.
 *   - src/templates/data/proofs.json: for each proven template, Red's moves that win (validity),
 *     and for each empty cell, Blue's moves that win once Blue owns it (minimality); a red stone
 *     that is not a terminal is removed instead. scripts/check-proofs.ts checks them.
 * Diagrams with more empty cells than MAX_EMPTY are skipped: every position there takes the
 * solver too long. Run from ui/ (it takes about an hour):
 *   npx esbuild scripts/prove-catalogue.ts --bundle --platform=node --outfile=/tmp/prove.cjs && node /tmp/prove.cjs
 *
 * Templates are proved from the smallest up, each with the proven templates of fewer cells: a
 * template that fits inside another is smaller, so no proof relies on itself.
 */
import { writeFileSync } from 'fs';
import catalogue from '../src/templates/data/catalogue.json';
import { type Card, cardOf, CARDS, type Entry } from '../src/templates/cards.js';
import { BUDGET, lemmaOf, setupOf, type TemplateProofs } from '../src/templates/engine.js';
import { BLUE, EMPTY, type Pattern, RED, Solver } from '../src/templates/solver.js';

const MAX_EMPTY = 40;
/** Offline, so a minimality proof may search longer than the trainer would. */
const MINIMALITY_BUDGET = 10 * BUDGET;
const entries = catalogue as Entry[];
const fromCatalogue = new Set(entries.map(entry => entry.id));
const isTemplate = (card: Card | null): card is Card => card?.kind === 'template' || card?.kind === 'pivot';
const candidates = [...CARDS.filter(card => !fromCatalogue.has(card.id) && isTemplate(card)), ...entries.map(entry => cardOf(entry, () => true)).filter(isTemplate)]
    .map(card => ({ card, size: setupOf(card).region.size }))
    .sort((a, b) => a.size - b.size);

const proved = new Set<string>();
const proofs: Record<string, TemplateProofs> = {};
const lemmas: { size: number; id: string; pattern: Pattern }[] = [];
for (const { card, size } of candidates) {
    const { region, start, goal } = setupOf(card);
    const empty = start.filter(colour => colour === EMPTY).length;
    if (empty > MAX_EMPTY) continue;
    const library = lemmas.filter(l => l.size < size);
    const solverOf = () => new Solver(region, goal, library.map(l => l.pattern));
    const solver = solverOf();
    const begin = performance.now();
    const result = solver.tryRedWins(start, BLUE, BUDGET);
    console.log(card.id, result, empty, `${Math.round(performance.now() - begin)} ms`);
    if (!result) continue;
    proved.add(card.id);
    const record: TemplateProofs = { library: library.map(l => l.id), valid: solver.proofOf(start, BLUE), minimal: {}, spare: [], undecided: [] };
    const terminals = new Set(goal.flat());
    for (let i = 0; i < start.length; i++) {
        if (terminals.has(i) || (start[i] !== EMPTY && start[i] !== RED)) continue;
        const without = start.slice();
        without[i] = start[i] === EMPTY ? BLUE : EMPTY;
        // A solver per cell: one solver's caches, never emptied, outgrow a Map over all the cells.
        const check = solverOf();
        const holds = check.tryRedWins(without, BLUE, MINIMALITY_BUDGET);
        if (holds === false) record.minimal[i] = check.proofOf(without, BLUE);
        else (holds ? record.spare : record.undecided).push(i);
    }
    if (record.spare.length || record.undecided.length) console.log('  spare', record.spare, 'undecided', record.undecided);
    proofs[card.id] = record;
    const pattern = lemmaOf(card);
    if (pattern) lemmas.push({ size, id: card.id, pattern });
}
const list = entries.map(entry => entry.id).filter(id => proved.has(id));
writeFileSync('src/templates/data/proved.json', `${JSON.stringify(list, null, 1)}\n`);
writeFileSync('src/templates/data/proofs.json', `${JSON.stringify(proofs)}\n`);
