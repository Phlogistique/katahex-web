/*
 * Checks the proofs in src/templates/data/proofs/ (see prove-catalogue.ts) by plain play, as
 * `Solver.checkProof` says: each template with the templates its proofs name. Run from ui/:
 *   npm run script check-proofs
 */
import { problemById } from '../src/templates/cards.js';
import { proofSetupOf, robustSetupOf, withoutCell } from '../src/templates/engine.js';
import { BLUE, RED, Solver } from '../src/templates/solver.js';
import { libraryOf, readProofs } from './proofs.js';

const proofs = readProofs();
let failures = 0;
for (const [id, record] of Object.entries(proofs)) {
    const { region, arrivals, paths } = proofSetupOf(problemById.get(id)!);
    const library = libraryOf(record);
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
    for (const { proof, ...side } of record.robust ?? []) {
        const { region, start, goal } = robustSetupOf(problemById.get(id)!, side);
        if (!new Solver(region, goal, library).checkProof(start, BLUE, RED, proof)) wrong.push(`pass-robust ${side.claim}.${side.ladder} row ${side.row}`);
    }
    if (wrong.length) console.log(id, 'does not check:', wrong.join(', '));
    failures += wrong.length;
}
console.log(Object.keys(proofs).length, 'templates,', failures, 'failures');
process.exit(failures ? 1 : 0);
