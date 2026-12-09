/*
 * Writes src/templates/data/kills.json: for each cells card whose cells Red can kill, Red's
 * answers to Blue's moves there (see kill.ts). The trainer reads them, and this script checks
 * each one position by position before writing it. Run from ui/:
 *   npx esbuild scripts/prove-kills.ts --bundle --platform=node --outfile=/tmp/kills.cjs && node /tmp/kills.cjs
 */
import { writeFileSync } from 'fs';
import { problemById } from '../src/templates/cards.js';
import { setupOf } from '../src/templates/engine.js';
import { killerOf, type Proof } from '../src/templates/kill.js';

const kills: Record<string, Proof> = {};
for (const card of [...problemById.values()].filter(card => card.kind === 'cells')) {
    const killer = killerOf(card.hexboard, setupOf(card));
    const proof = killer.proof();
    // Cells already dead need no answer: nothing to teach.
    if (!proof || Object.values(proof['']).every(answers => answers.includes('-'))) continue;
    if (!killer.check(proof)) throw new Error(`${card.id}: the proof does not check`);
    kills[card.id] = proof;
    console.log(card.id, Object.keys(proof).length, 'positions');
}
writeFileSync('src/templates/data/kills.json', `${JSON.stringify(kills)}\n`);
