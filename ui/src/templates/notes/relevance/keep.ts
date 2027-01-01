/*
 * For templates listed by attacks.ts, which replies to each attack keep the template's goal, by
 * the exact solver on the template's own diagram. Bundle it like attacks.ts, then:
 *   node build/keep.cjs <keep.json> <template id>...
 * Writes { id: { attacked: [replies that keep] } }: indexes into the template's empty cells, -1 if
 * it may be left unanswered, and null where the solver gave up after BUDGET positions.
 */
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { problemById } from '../../cards.js';
import { allPatterns, setupOf } from '../../engine.js';
import { hexKey } from '../../geometry.js';
import { BLUE, RED, Solver, withStone } from '../../solver.js';

const BUDGET = 2000;

const [out, ...ids] = process.argv.slice(2);
const result = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
for (const id of ids.filter(id => !(id in result))) {
    const card = problemById.get(id)!;
    // A card with several claims keeps its promise if one of them still holds.
    const solvers = card.claims.map((_, claim) => {
        const { region, goal } = setupOf(card, claim);
        return new Solver(region, goal, allPatterns());
    });
    const { position, region, start } = setupOf(card);
    const stones = new Set([...position.red, ...position.blue].map(hexKey));
    const carrier = position.region.filter(h => !stones.has(hexKey(h))).map(h => region.at(h)!);
    const holds = (s: Uint8Array) => {
        const answers = solvers.map(solver => solver.tryRedWins(s, BLUE, BUDGET));
        return answers.includes(true) ? true : answers.includes(undefined) ? undefined : false;
    };
    result[id] = Object.fromEntries(carrier.map((cell, attacked) => {
        const s = withStone(start, cell, BLUE);
        const replies = [-1, ...carrier.keys()].filter(i => i !== attacked).map(i => [i, holds(i < 0 ? s : withStone(s, carrier[i], RED))] as const);
        return [attacked, replies.some(([, kept]) => kept === undefined) ? null : replies.filter(([, kept]) => kept).map(([i]) => i)];
    }));
    writeFileSync(out, JSON.stringify(result));
    console.log(id);
}
