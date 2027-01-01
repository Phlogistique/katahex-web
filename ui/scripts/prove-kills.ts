/*
 * Writes src/templates/data/kills.json: for each cells card whose cells Red can kill, Red's
 * answers to Blue's moves there (see kill.ts). The trainer reads them, and this script checks
 * each one position by position before writing it. Run from ui/:
 *   npm run script prove-kills
 */
import { writeFileSync } from 'fs';
import { cardOf, type Entry, wantsCard } from '../src/templates/cards.js';
import catalogue from '../src/templates/data/catalogue.json';
import { setupOf } from '../src/templates/engine.js';
import { killerOf, type Proof, targetsOf } from '../src/templates/kill.js';

const kills: Record<string, Proof> = {};
for (const entry of (catalogue as Entry[]).filter(wantsCard)) {
    const card = cardOf(entry, () => true);
    if (card?.kind !== 'cells') continue;
    const setup = setupOf(card);
    const killer = killerOf(card, setup);
    const proof = killer.proof();
    // Cells that need no answer at first have no kill exercise: cards.test.ts proves their claims.
    if (!proof || Object.values(proof[''] ?? {}).every(answers => answers.includes('-'))) continue;
    if (!killer.check(proof)) throw new Error(`${card.id}: the proof does not check`);
    kills[card.id] = killer.proof(targetsOf(card, setup))!;
    console.log(card.id, Object.keys(kills[card.id]).length, 'positions');
}
writeFileSync('src/templates/data/kills.json', `${JSON.stringify(kills)}\n`);
