/*
 * Writes src/templates/data/static-wins.json: how many PlayHex games end in a win the solver's
 * static rules prove, and which templates those proofs use. Run from ui/:
 *   npm run script static-wins -- <export.json.gz> [--humans]
 * --humans keeps only games between two humans and writes static-wins-humans.json. --sample=N
 * takes N games spread evenly over the export. A game takes about a second on one core.
 *
 * Each game's result is appended to static-wins[-humans]-games.jsonl as it comes, so a run that
 * stops resumes where it left off; the summary is written once every game is in. A won game's
 * line holds the game as a Hexplorer hash with the cursor on that game's position below, and the
 * patterns of the proof there; the catalogue computes the proof again to show it.
 *
 * The static rules are in src/templates/staticWin.ts. For each game whose final position is won
 * this way by the winner (or, after a loss on time, by the loser), the script goes back over the
 * positions after the winner's moves, and the final one, to the first of the last run of positions
 * won this way. There the proof is the winner's chain, or threats the loser cannot all stop: the
 * one that needs the earliest cards (see `staticProof`). It counts the links of the proof there,
 * the ladder L_k of each ladder link, and the ladder creation template it starts from, if any:
 * `templates` in the proof as found, `recognized` in the proof with the templates its links make.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { isMainThread, parentPort, Worker, workerData } from 'worker_threads';
import { gunzipSync } from 'zlib';
import { movesToHexworldString } from '../src/shared/app/hexworld.js';
import { ladderOf } from '../src/templates/engine.js';
import { type ProofLink, staticProof } from '../src/templates/staticWin.js';

interface Game {
    id: string;
    boardsize: number;
    moves: string;
    winner: 'red' | 'blue';
    outcome: string;
    playerRedType: string;
    playerBlueType: string;
}

/** One game's line in the results file. */
interface Line {
    id: string;
    outcome: string;
    /** Moves before the end of the position. */
    before?: number;
    player?: 'red' | 'blue';
    hexplorer?: string;
    /** The patterns of the proof's links. */
    patterns?: string[];
    /** The same once links that make a template are replaced by it. */
    recognized?: string[];
}

/** For one player: from the end back over the positions after their moves, the first of the last run won statically, and its proof. */
const firstWin = (game: Game, player: 'red' | 'blue'): Line | null => {
    const moves = game.moves.split(' ');
    const { wins, proof } = staticProof(game.boardsize, moves, player);
    let k = moves.length + 1;
    // Move j is Red's if j is even: the player is to move after j moves if j is even for Red.
    for (let j = moves.length; j >= 0; j--) {
        if (j < moves.length && j % 2 === (player === 'blue' ? 1 : 0)) continue;
        if (!wins(j)) break;
        k = j;
    }
    if (k > moves.length) return null;
    const { needed, recognized } = proof(k)!;
    const patterns = (links: ProofLink[]) => [...new Set(links.flatMap(link => [link.pattern, link.creation ?? [], link.parts ?? []].flat()))];
    const hash = (part: string[]) => movesToHexworldString(part as Parameters<typeof movesToHexworldString>[0]);
    return {
        id: game.id, outcome: game.outcome, before: moves.length - k, player,
        hexplorer: `${game.boardsize}c1,${hash(moves.slice(0, k))}${k < moves.length ? `,${hash(moves.slice(k))}` : ''}`,
        patterns: patterns(needed), recognized: patterns(recognized),
    };
};

const WORKERS = 4;

if (isMainThread) {
    const source = process.argv[2];
    const humans = process.argv.includes('--humans');
    const sample = Number(process.argv.find(arg => arg.startsWith('--sample='))?.slice('--sample='.length) ?? Infinity);
    const all = (JSON.parse(gunzipSync(readFileSync(source)).toString()) as Game[])
        .filter(game => !humans || (game.playerRedType === 'player' && game.playerBlueType === 'player'));
    // Every k-th game: the export is in date order.
    const stride = Math.max(1, Math.floor(all.length / sample));
    const games = all.filter((_, i) => i % stride === 0).slice(0, sample);
    const out = `src/templates/data/static-wins${humans ? '-humans' : ''}`;
    const lines = new Map<string, Line>();
    if (existsSync(`${out}-games.jsonl`)) {
        for (const text of readFileSync(`${out}-games.jsonl`, 'utf8').split('\n').filter(Boolean)) {
            const line = JSON.parse(text) as Line;
            lines.set(line.id, line);
        }
    }
    const summarize = () => {
        const byOutcome: Record<string, { games: number; won: number }> = {};
        const before: Record<number, number> = {};
        const templates: Record<string, number> = {};
        const recognized: Record<string, number> = {};
        const count = (into: Record<string, number>, patterns: string[]) => {
            for (const id of new Set(patterns.flatMap(pattern => [pattern, ladderOf(pattern) ?? []].flat()))) into[id] = (into[id] ?? 0) + 1;
        };
        let won = 0;
        for (const game of games) {
            const line = lines.get(game.id)!;
            const counts = byOutcome[line.outcome] ??= { games: 0, won: 0 };
            counts.games++;
            if (line.before === undefined) continue;
            won++;
            counts.won++;
            before[line.before] = (before[line.before] ?? 0) + 1;
            count(templates, line.patterns!);
            count(recognized, line.recognized!);
        }
        const sorted = (counts: Record<string, number>) => Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]));
        writeFileSync(`${out}.json`, `${JSON.stringify({
            source: source.split('/').pop(), games: games.length, won, byOutcome, movesBeforeEnd: before,
            templates: sorted(templates), recognized: sorted(recognized),
        }, null, 1)}\n`);
        process.exit(0);
    };
    const todo = games.filter(game => !lines.has(game.id));
    console.log(`${games.length - todo.length} games already done, ${todo.length} to go`);
    if (!todo.length) summarize();
    let done = 0;
    const started = Date.now();
    const parts = Array.from({ length: WORKERS }, (_, w) => todo.filter((_, i) => i % WORKERS === w));
    parts.forEach(part => new Worker(__filename, { workerData: part }).on('message', (line: Line) => {
        lines.set(line.id, line);
        appendFileSync(`${out}-games.jsonl`, `${JSON.stringify(line)}\n`);
        if (++done % 1000 === 0) console.log(`${done} / ${todo.length}, ${Math.round((Date.now() - started) / 1000)} s`);
        if (done === todo.length) summarize();
    }));
} else {
    for (const game of workerData as Game[]) {
        const loser = game.winner === 'red' ? 'blue' : 'red';
        const win = firstWin(game, game.winner) ?? (game.outcome === 'time' ? firstWin(game, loser) : null);
        parentPort!.postMessage(win ?? { id: game.id, outcome: game.outcome });
    }
}
