/*
 * Checks the proofs in src/templates/data/proofs/ (see prove-catalogue.ts) by plain play, as
 * `Solver.checkProof` says: each template with the templates its proofs name. Run from ui/:
 *   npx esbuild scripts/check-proofs.ts --bundle --platform=node --outfile=/tmp/check.cjs && node /tmp/check.cjs
 */
import { problemById } from '../src/templates/cards.js';
import { lemmaOf, proofSetupOf, withoutCell } from '../src/templates/engine.js';
import { BLUE, RED, Solver } from '../src/templates/solver.js';
import { readProofs } from './proofs.js';

const proofs = readProofs();
let failures = 0;
for (const [id, record] of Object.entries(proofs)) {
    const { region, arrivals, paths } = proofSetupOf(problemById.get(id)!);
    const library = record.library.map(l => lemmaOf(problemById.get(l)!)!);
    const solverOf = (k: number) => new Solver(region, arrivals[k].goal, library);
    const wrong: string[] = [];
    arrivals.forEach(({ start }, k) => {
        if (!solverOf(k).checkProof(start, BLUE, RED, k ? record.others![k - 1] : record.valid)) wrong.push(`validity ${k}`);
    });
    for (const [cell, proof] of Object.entries(record.minimal)) {
        const k = record.minimalIn?.[+cell] ?? 0;
        const { start } = arrivals[k];
        const without = withoutCell(start, +cell, paths);
        if (!solverOf(k).checkProof(without, BLUE, BLUE, proof)) wrong.push(`cell ${cell}`);
    }
    if (wrong.length) console.log(id, 'does not check:', wrong.join(', '));
    failures += wrong.length;
}
console.log(Object.keys(proofs).length, 'templates,', failures, 'failures');
process.exit(failures ? 1 : 0);
