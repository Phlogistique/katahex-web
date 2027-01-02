/*
 * Writes src/templates/data/answers/<card>.json: Red's winning answers in the positions where the
 * trainer waits for the player's first answer, if the page is slow to find them: a puzzle's start,
 * or each first intrusion for a player fluent in direct connections only (the trainer drops some of
 * them as the player gets fluent in more). Each position is searched in a process of its own.
 * Positions already stored are kept, unless the card has changed: to search them again, delete the
 * file. Run from ui/, for every card (hours), a shard of them, or some:
 *   npm run script prove-answers -- [--jobs=1] [--shard=k/n] [ids...]
 */
import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { promisify } from 'util';
import { type Card, cardById, CARDS } from '../src/templates/cards.js';
import { type Answers, BUDGET, CardEngine } from '../src/templates/engine.js';
import { escapeOf } from '../src/templates/ladders.js';
import { BLUE, emptyCells, RED, withStone } from '../src/templates/solver.js';
import { inShard } from './proofs.js';

const DIR = 'src/templates/data/answers';
/** About a second: the page finds the answers by itself in a position that takes no more searched positions. */
const QUICK = 500;
const args = process.argv.slice(2);

const engineOf = (card: Card, arrival: number) => {
    const engine = new CardEngine(card, CARDS.slice(0, CARDS.indexOf(card)).map(c => c.id), { arrival });
    engine.fluent = new Set(['direct']);
    return engine;
};

if (args[0] === '--position') {
    const [, id, arrival, position] = args;
    const engine = engineOf(cardById.get(id)!, Number(arrival));
    const solvers = [engine.full, ...engine.allStones ? [engine.allStones] : []];
    const state = Uint8Array.from(position, Number);
    let undecided = false;
    const wins = solvers.map(solver => emptyCells(state).filter(i => {
        const result = !undecided && solver.tryRedWins(withStone(state, i, RED), BLUE, 10 * BUDGET);
        undecided ||= result === undefined;
        return result;
    }));
    console.log(JSON.stringify({ wins, undecided, nodes: solvers.reduce((sum, solver) => sum + solver.nodes, 0) }));
} else {
    const ids = args.filter(arg => !arg.startsWith('--'));
    const unknown = ids.filter(id => !cardById.has(id));
    if (unknown.length) throw new Error(`no such card: ${unknown}`);
    const jobs = Number(args.find(arg => arg.startsWith('--jobs='))?.slice('--jobs='.length) ?? 1);
    const asked = CARDS.filter(card => ['template', 'pivot', 'escape', 'puzzle'].includes(card.kind) && (!ids.length || ids.includes(card.id)));
    mkdirSync(DIR, { recursive: true });
    const queue = asked.filter(inShard).flatMap(card => {
        const file = `${DIR}/${card.id}.json`;
        const before: Answers = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
        const answers: Answers = {};
        const save = () => {
            const found = Object.entries(answers).filter(([, { positions }]) => Object.keys(positions).length)
                .map(([arrival, { setup, positions }]) => [arrival, { setup, positions: Object.fromEntries(Object.entries(positions).sort()) }]);
            if (found.length) writeFileSync(file, `${JSON.stringify(Object.fromEntries(found))}\n`);
            else rmSync(file, { force: true });
        };
        const waiting = [...escapeOf(card)?.drills ?? card.claims.keys()].flatMap(arrival => {
            const engine = engineOf(card, arrival);
            const { start } = engine.setup;
            const same = before[arrival]?.setup === engine.fingerprint;
            const { positions } = answers[arrival] = same ? before[arrival] : { setup: engine.fingerprint, positions: {} };
            return (card.kind === 'puzzle' ? [start] : engine.intrusions().map(i => withStone(start, i, BLUE)))
                .map(s => s.join('')).filter(position => !positions[position])
                .map(position => ({ id: card.id, arrival: `${arrival}`, position, store(wins: number[][]) { positions[position] = wins; save(); } }));
        });
        save();
        return waiting;
    });
    const waiting = queue[Symbol.iterator]();
    for (let i = 0; i < jobs; i++) void (async () => {
        for (const { id, arrival, position, store } of waiting) {
            try {
                const { stdout } = await promisify(execFile)(process.execPath, [process.argv[1], '--position', id, arrival, position]);
                const { wins, undecided, nodes } = JSON.parse(stdout) as { wins: number[][]; undecided: boolean; nodes: number };
                console.log(id, arrival, position, `${nodes} positions searched`, undecided ? 'undecided' : '');
                if (!undecided && nodes > QUICK) store(wins);
            } catch (error) {
                console.log(id, arrival, position, `failed: ${error}`);
            }
        }
    })();
}
