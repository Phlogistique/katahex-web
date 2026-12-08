/*
 * Proves every template, written or from the catalogue, and stores the proofs:
 *   - src/templates/data/proved.json: the catalogue's templates the solver proves within the
 *     trainer's budget, with Blue to move. Only those get a defence exercise. Also the ladder
 *     escapes proven in each of their positions (ladders.ts), with a larger budget: the solver
 *     uses those as links.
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
import { type Card, cardOf, CARDS, type Entry, SILENT_ESCAPES } from '../src/templates/cards.js';
import { BUDGET, lemmaOf, proofSetupOf, type TemplateProofs } from '../src/templates/engine.js';
import { escapeOf } from '../src/templates/ladders.js';
import { BLUE, EMPTY, type Goal, type Pattern, RED, Solver } from '../src/templates/solver.js';

const MAX_EMPTY = 40;
/** Offline, so a minimality proof may search longer than the trainer would. Ladder escapes are not cards: their validity too. */
const MINIMALITY_BUDGET = 10 * BUDGET;
const entries = catalogue as Entry[];
const fromCatalogue = new Set(entries.map(entry => entry.id));
const isTemplate = (card: Card | null): card is Card => card?.kind === 'template' || card?.kind === 'pivot';
const candidates = [
    ...CARDS.filter(card => !fromCatalogue.has(card.id) && isTemplate(card)),
    ...entries.map(entry => cardOf(entry, () => true)).filter(isTemplate),
    ...[...CARDS, ...SILENT_ESCAPES].filter(card => escapeOf(card)),
].map(card => ({ card, size: proofSetupOf(card).region.size })).sort((a, b) => a.size - b.size);

const proved = new Set<string>();
const proofs: Record<string, TemplateProofs> = {};
const lemmas: { size: number; id: string; pattern: Pattern }[] = [];
for (const { card, size } of candidates) {
    const { region, arrivals, cells } = proofSetupOf(card);
    const empty = arrivals[0].start.filter(colour => colour === EMPTY).length;
    if (empty > MAX_EMPTY) continue;
    const library = lemmas.filter(l => l.size < size);
    // A solver per check: one solver's caches, never emptied, outgrow a Map over all the cells.
    const solverOf = (goal: Goal) => new Solver(region, goal, library.map(l => l.pattern));
    const begin = performance.now();
    const budget = escapeOf(card) ? MINIMALITY_BUDGET : BUDGET;
    const valid = [];
    for (const { start, goal } of arrivals) {
        const solver = solverOf(goal);
        const result = solver.tryRedWins(start, BLUE, budget);
        valid.push(result ? solver.proofOf(start, BLUE) : null);
        if (!result) break;
    }
    const holds = valid.length === arrivals.length && valid.every(Boolean);
    console.log(card.id, holds, empty, `${Math.round(performance.now() - begin)} ms`);
    if (!holds) continue;
    proved.add(card.id);
    const record: TemplateProofs = { library: library.map(l => l.id), valid: valid[0]!, minimal: {}, spare: [], undecided: [] };
    if (arrivals.length > 1) record.others = valid.slice(1) as TemplateProofs['valid'][];
    const terminals = new Set(arrivals.flatMap(a => a.goal.flat()));
    for (const i of cells) {
        const first = arrivals[0].start;
        if (terminals.has(i) || (first[i] !== EMPTY && first[i] !== RED)) continue;
        // Needed if some position fails without it.
        let undecided = false;
        for (const [k, { start, goal }] of arrivals.entries()) {
            const without = start.slice();
            without[i] = start[i] === EMPTY ? BLUE : EMPTY;
            const check = solverOf(goal);
            const result = check.tryRedWins(without, BLUE, MINIMALITY_BUDGET);
            if (result === undefined) undecided = true;
            if (result !== false) continue;
            record.minimal[i] = check.proofOf(without, BLUE);
            if (k) (record.minimalIn ??= {})[i] = k;
            break;
        }
        if (!(i in record.minimal)) (undecided ? record.undecided : record.spare).push(i);
    }
    if (record.spare.length || record.undecided.length) console.log('  spare', record.spare, 'undecided', record.undecided);
    proofs[card.id] = record;
    const pattern = lemmaOf(card);
    if (pattern) lemmas.push({ size, id: card.id, pattern });
}
const list = entries.map(entry => entry.id).filter(id => proved.has(id));
writeFileSync('src/templates/data/proved.json', `${JSON.stringify(list, null, 1)}\n`);
writeFileSync('src/templates/data/proofs.json', `${JSON.stringify(proofs)}\n`);
