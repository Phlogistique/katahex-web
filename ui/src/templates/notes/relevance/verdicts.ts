/*
 * For the attacks listed by attacks.ts: whether each reply keeps the template, by the exact solver
 * on the template's own diagram. Bundle it like attacks.ts, then:
 *   node build/verdicts.cjs <attacks.jsonl> <verdicts.json> [seconds per template]
 * Writes { id: { "attacked reply": kept } }: null where the solver gave up. "k -1" also says
 * whether the template stands with Blue on cell k, for the control. A run resumes.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, writeFileSync } from 'fs';
import { problemById } from '../../cards.js';
import { allPatterns, setupOf } from '../../engine.js';
import { hexKey } from '../../geometry.js';
import { BLUE, RED, Solver, withStone } from '../../solver.js';

const BUDGET = 2000;
const [source, out, seconds = '60'] = process.argv.slice(2);

const asked = new Map<string, Map<string, number>>();
const ask = (id: string, key: string) => {
    if (!asked.has(id)) asked.set(id, new Map());
    asked.get(id)!.set(key, (asked.get(id)!.get(key) ?? 0) + 1);
};
// The file is longer than the longest string.
const file = openSync(source, 'r');
const buffer = Buffer.alloc(1 << 24);
let rest = '';
for (let size; (size = readSync(file, buffer)) > 0;) {
    const lines = (rest + buffer.toString('latin1', 0, size)).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
        const { id, attacked, reply, broken } = JSON.parse(line);
        if (broken !== null) ask(id, `${broken} -1`);
        if (reply !== null) ask(id, `${attacked} ${reply}`);
    }
}
closeSync(file);

const result = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
const total = (id: string) => [...asked.get(id)!.values()].reduce((a, b) => a + b);
for (const id of [...asked.keys()].filter(id => !(id in result)).sort((a, b) => total(b) - total(a))) {
    const card = problemById.get(id)!;
    // A card with several claims keeps its promise if one of them still holds.
    const solvers = card.claims.map((_, claim) => {
        const { region, goal } = setupOf(card, claim);
        return new Solver(region, goal, allPatterns());
    });
    const { position, region, start } = setupOf(card);
    const stones = new Set([...position.red, ...position.blue].map(hexKey));
    const carrier = position.region.filter(h => !stones.has(hexKey(h))).map(h => region.at(h)!);
    const started = Date.now();
    result[id] = Object.fromEntries([...asked.get(id)!].sort((a, b) => b[1] - a[1]).map(([key]) => {
        if (Date.now() - started > Number(seconds) * 1000) return [key, null];
        const [attacked, reply] = key.split(' ').map(Number);
        const s = withStone(start, carrier[attacked], BLUE);
        const answers = solvers.map(solver => solver.tryRedWins(reply < 0 ? s : withStone(s, carrier[reply], RED), BLUE, BUDGET));
        return [key, answers.includes(true) ? true : answers.includes(undefined) ? null : false];
    }));
    writeFileSync(out, JSON.stringify(result));
    const verdicts = Object.values(result[id]);
    console.log(`${id}: ${verdicts.length} replies, ${verdicts.filter(v => v === null).length} undecided, ${Math.round((Date.now() - started) / 1000)} s`);
}
