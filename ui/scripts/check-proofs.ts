/*
 * Checks src/templates/data/proofs.json (see prove-catalogue.ts) without searching: each template
 * with the templates its proofs name. Run from ui/:
 *   npx esbuild scripts/check-proofs.ts --bundle --platform=node --outfile=/tmp/check.cjs && node /tmp/check.cjs
 */
import proofs from '../src/templates/data/proofs.json';
import { cardById } from '../src/templates/cards.js';
import { lemmaOf, setupOf, type TemplateProofs } from '../src/templates/engine.js';
import { BLUE, EMPTY, RED, Solver } from '../src/templates/solver.js';

let failures = 0;
for (const [id, record] of Object.entries(proofs as Record<string, TemplateProofs>)) {
    const card = cardById.get(id)!;
    const { region, start, goal } = setupOf(card);
    const solver = new Solver(region, goal, record.library.map(l => lemmaOf(cardById.get(l)!)!));
    const wrong: string[] = [];
    if (!solver.checkProof(start, BLUE, RED, record.valid)) wrong.push('validity');
    for (const [cell, proof] of Object.entries(record.minimal)) {
        const without = start.slice();
        without[+cell] = start[+cell] === EMPTY ? BLUE : EMPTY;
        if (!solver.checkProof(without, BLUE, BLUE, proof)) wrong.push(`cell ${cell}`);
    }
    if (wrong.length) console.log(id, 'does not check:', wrong.join(', '));
    failures += wrong.length;
}
console.log(Object.keys(proofs).length, 'templates,', failures, 'failures');
