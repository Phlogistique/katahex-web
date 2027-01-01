/*
 * Writes src/templates/data/answers.json: Red's winning answers in the positions where the trainer
 * waits for the player's first answer, if the page is slow to find them: a puzzle's start, or each
 * first intrusion for a player fluent in direct connections only (the trainer drops some of them
 * as the player gets fluent in more). Each position is searched in a process of its own.
 * Run from ui/, for every card (hours) or for some, whose stored answers are then replaced:
 *   npm run script prove-answers -- [--jobs=1] [ids...]
 */
import { execFile } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { promisify } from 'util';
import { type Card, cardById, CARDS } from '../src/templates/cards.js';
import { type Answers, BUDGET, CardEngine } from '../src/templates/engine.js';
import { escapeOf } from '../src/templates/ladders.js';
import { BLUE, emptyCells, RED, withStone } from '../src/templates/solver.js';

const FILE = 'src/templates/data/answers.json';
/** The page finds the answers by itself in a position that takes no more searched positions than this. */
const QUICK = 300;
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
    const verdicts = solvers.map(solver => emptyCells(state).map(i => ({ i, wins: solver.tryRedWins(withStone(state, i, RED), BLUE, 10 * BUDGET) })));
    console.log(JSON.stringify({
        wins: verdicts.map(list => list.filter(v => v.wins).map(v => v.i)),
        undecided: verdicts.flat().filter(v => v.wins === undefined).length,
        nodes: solvers.reduce((sum, solver) => sum + solver.nodes, 0),
    }));
} else {
    const ids = args.filter(arg => !arg.startsWith('--'));
    const jobs = Number(args.find(arg => arg.startsWith('--jobs='))?.slice('--jobs='.length) ?? 1);
    const asked = CARDS.filter(card => ['template', 'pivot', 'escape', 'puzzle'].includes(card.kind) && (!ids.length || ids.includes(card.id)));
    const queue = asked.flatMap(card => [...escapeOf(card)?.drills ?? card.claims.keys()].flatMap(arrival => {
        const engine = engineOf(card, arrival);
        const { start } = engine.setup;
        const positions = card.kind === 'puzzle' ? [start] : engine.intrusions().map(i => withStone(start, i, BLUE));
        return positions.map(s => ({ id: card.id, arrival: `${arrival}`, position: s.join(''), wins: undefined as number[][] | undefined }));
    }));
    const stored: Answers = ids.length ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
    for (const { id } of asked) delete stored[id];
    const save = () => {
        const found = structuredClone(stored);
        for (const { id, arrival, position, wins } of queue) if (wins) ((found[id] ??= {})[arrival] ??= {})[position] = wins;
        writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(CARDS.filter(card => found[card.id]).map(card => [card.id, found[card.id]])))}\n`);
    };
    const waiting = queue[Symbol.iterator]();
    for (let i = 0; i < jobs; i++) void (async () => {
        for (const job of waiting) {
            const { stdout } = await promisify(execFile)(process.execPath, [process.argv[1], '--position', job.id, job.arrival, job.position]);
            const { wins, undecided, nodes } = JSON.parse(stdout) as { wins: number[][]; undecided: number; nodes: number };
            console.log(job.id, job.arrival, job.position, `${nodes} positions searched`, undecided ? `${undecided} answers undecided` : '');
            if (!undecided && nodes > QUICK) job.wins = wins;
            save();
        }
    })();
}
