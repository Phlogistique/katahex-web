/*
 * Times the solver. Run from ui/:
 *   npx esbuild scripts/bench-solver.ts --bundle --platform=node --outfile=/tmp/bench.cjs && node /tmp/bench.cjs
 *
 * - Warm-up: what the trainer does when a defence starts. It opens the card with every earlier
 *   card known, places Blue's first intrusion, and finds all of Red's winning answers. The worker
 *   answers calls in order, so the player's first answer waits for this.
 * - Proofs: the validity proof of templates from data/proofs.json, each with the library its
 *   stored proof names.
 * A proof also prints the positions it searched: if they change, the search changed, not just its speed.
 */
import proofs from '../src/templates/data/proofs.json';
import { cardById, CARDS, problemById } from '../src/templates/cards.js';
import { CardEngine, lemmaOf, setupOf, type TemplateProofs } from '../src/templates/engine.js';
import { BLUE, Solver } from '../src/templates/solver.js';

const WARM_UP = ['iv-1a', 'iv-1b', 'toms-move', 'edge-template-v2g', 'king-a6-2'];
const PROOFS = ['king-a5-12', 'edge-template-v2d', 'toms-move-alternative-connection-up', 'king-a6-2',
    'edge-template-iv2r', 'edge-template-v2h', 'pivoting-template-5th-row-d'];

const ms = (since: number) => Math.round(performance.now() - since);
let total = 0;

for (const id of WARM_UP) {
    const card = cardById.get(id)!;
    const known = CARDS.slice(0, CARDS.indexOf(card)).map(c => c.id);
    let begin = performance.now();
    const engine = new CardEngine(card, known);
    const open = ms(begin);
    const state = engine.setup.start.slice();
    if (card.kind !== 'puzzle') state[engine.intrusions()[0]] = BLUE;
    begin = performance.now();
    const { wins, unknown } = engine.redAnswers(state);
    const warm = ms(begin);
    total += open + warm;
    console.log(`warm-up ${id}: open ${open} ms, answers ${warm} ms (${wins.length} win, ${unknown.length} undecided)`);
}

for (const id of PROOFS) {
    const record = (proofs as Record<string, TemplateProofs>)[id];
    const { region, start, goal } = setupOf(cardById.get(id)!);
    const solver = new Solver(region, goal, record.library.map(l => lemmaOf(problemById.get(l)!)!));
    const begin = performance.now();
    const result = solver.tryRedWins(start, BLUE, Infinity);
    const time = ms(begin);
    total += time;
    console.log(`proof ${id}: ${result} in ${time} ms, ${solver.nodes} positions, ${Math.round(time * 1000 / solver.nodes)} µs each`);
}
console.log(`total ${total} ms`);
