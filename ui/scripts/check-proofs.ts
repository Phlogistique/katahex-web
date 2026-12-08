/*
 * Checks src/templates/data/proofs.json (see prove-catalogue.ts) without searching: each template
 * with the templates its proofs name. Run from ui/:
 *   npx esbuild scripts/check-proofs.ts --bundle --platform=node --outfile=/tmp/check.cjs && node /tmp/check.cjs
 */
import proofs from '../src/templates/data/proofs.json';
import { problemById } from '../src/templates/cards.js';
import { lemmaOf, proofSetupOf, type TemplateProofs } from '../src/templates/engine.js';
import { BLUE, EMPTY, RED, Solver } from '../src/templates/solver.js';

let failures = 0;
for (const [id, record] of Object.entries(proofs as Record<string, TemplateProofs>)) {
    const { region, arrivals } = proofSetupOf(problemById.get(id)!);
    const library = record.library.map(l => lemmaOf(problemById.get(l)!)!);
    const solverOf = (k: number) => new Solver(region, arrivals[k].goal, library);
    const wrong: string[] = [];
    arrivals.forEach(({ start }, k) => {
        if (!solverOf(k).checkProof(start, BLUE, RED, k ? record.others![k - 1] : record.valid)) wrong.push(`validity ${k}`);
    });
    for (const [cell, proof] of Object.entries(record.minimal)) {
        const k = record.minimalIn?.[+cell] ?? 0;
        const { start } = arrivals[k];
        const without = start.slice();
        without[+cell] = start[+cell] === EMPTY ? BLUE : EMPTY;
        if (!solverOf(k).checkProof(without, BLUE, BLUE, proof)) wrong.push(`cell ${cell}`);
    }
    if (wrong.length) console.log(id, 'does not check:', wrong.join(', '));
    failures += wrong.length;
}
console.log(Object.keys(proofs).length, 'templates,', failures, 'failures');
