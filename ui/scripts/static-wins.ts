/*
 * Writes src/templates/data/static-wins.json: how many PlayHex games end in a win the solver's
 * static rules prove, and which templates those proofs use. Run from ui/:
 *   npx esbuild scripts/static-wins.ts --bundle --platform=node --outfile=/tmp/static.cjs && node /tmp/static.cjs <export.json.gz> [--humans]
 * --humans keeps only games between two humans and writes static-wins-humans.json. --sample=N
 * takes N games spread evenly over the export. A game takes about a second on one core.
 *
 * The static rules are those the solver applies at each position before searching (`evaluate` in
 * solver.ts), on the whole board, with Red's top edge as a row of red stones above it:
 *   - the player is connected, or chained to both edges by links whose carriers do not overlap;
 *   - with the player to move: some move makes such a chain;
 *   - with the opponent to move: every opponent move leaves a move that makes such a chain (the
 *     moves that do, with their carriers, have no cell in common: the opponent's mustplay is empty).
 * For each game whose final position is won this way by the winner (or, after a loss on time,
 * by the loser), the script goes back move by move to the first position of the last run of
 * positions won this way, and counts the links of the proof there, and the ladder L_k of each
 * ladder link.
 */
import { readFileSync, writeFileSync } from 'fs';
import { isMainThread, parentPort, Worker, workerData } from 'worker_threads';
import { gunzipSync } from 'zlib';
import { allPatterns } from '../src/templates/engine.js';
import { type Hex } from '../src/templates/geometry.js';
import { BLUE, type Chain, EDGE, EMPTY, RED, Region, Solver } from '../src/templates/solver.js';

const MAX_LINKS = 8;

/** A ladder into an escape is also Selinger's ladder L_k of the escape's row, the catalogue's `ladder-row-k`. */
const ladderOf = new Map(allPatterns().flatMap(p => p.kind === 'escape' ? [[p.id, `ladder-row-${p.ladder.row}`]] : []));

interface Game {
    boardsize: number;
    moves: string;
    winner: 'red' | 'blue';
    outcome: string;
    playerRedType: string;
    playerBlueType: string;
}

/**
 * For a board of size n, the player's view with their edges at the bottom and top, in the
 * trainer's coordinates (geometry.ts): c = x + y, r = n - y + 1, and the row r = n + 1 above for
 * the top edge. Blue's view transposes the board. `cell(x, y, blue)`: a board cell's index.
 */
const boards = new Map<number, { solver: Solver; cell: (x: number, y: number, blue: boolean) => number }>();
const boardOf = (n: number) => {
    if (!boards.has(n)) {
        const hexes: Hex[] = [];
        for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) hexes.push({ c: x + y, r: n - y + 1 });
        const top = Array.from({ length: n + 1 }, (_, i) => ({ c: i + 1, r: n + 1 }));
        const region = new Region([...hexes, ...top], true, [top], n + 1);
        const solver = new Solver(region, [[region.top!, EDGE]], allPatterns());
        boards.set(n, { solver, cell: (x, y, blue) => blue ? y - 1 + (x - 1) * n : x - 1 + (y - 1) * n });
    }
    return boards.get(n)!;
};

const column = (letters: string) => [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 96, 0);

/** The board after each number of moves: who owns each cell (1 Red, 2 Blue), and from which move on. */
const replay = (game: Game) => {
    const n = game.boardsize;
    const owner = new Uint8Array(n * n);
    const time = new Int32Array(n * n);
    const moves = game.moves.split(' ');
    moves.forEach((move, i) => {
        if (move === 'swap-pieces') {
            // Red's first stone becomes Blue's, mirrored across the long diagonal.
            const cell = owner.findIndex(o => o !== 0);
            const [x, y] = [cell % n, Math.floor(cell / n)];
            owner[cell] = 0;
            owner[y + x * n] = 2;
            time[y + x * n] = i;
            return;
        }
        const match = /^([a-z]+)(\d+)$/.exec(move);
        if (!match) return;
        const cell = column(match[1]) - 1 + (Number(match[2]) - 1) * n;
        owner[cell] = i % 2 ? 2 : 1;
        time[cell] = i;
    });
    return { n, owner, time, length: moves.length };
};

/** The proof's links if the player wins by the static rules, else null. */
const proof = (solver: Solver, s: Uint8Array, empties: number[], toMove: boolean): Chain['links'] | null => {
    const chain = solver.connection(s, MAX_LINKS);
    if (chain) return chain.links;
    let must = new Set(empties);
    const links: Chain['links'] = [];
    for (const m of empties) {
        s[m] = RED;
        const threat = solver.connection(s, MAX_LINKS);
        s[m] = EMPTY;
        if (!threat) continue;
        if (toMove) return threat.links;
        const fewer = new Set([m, ...threat.carrier].filter(i => must.has(i)));
        if (fewer.size === must.size) continue;
        must = fewer;
        links.push(...threat.links);
        if (!must.size) return links;
    }
    return null;
};

interface Win {
    /** How many moves before the end. */
    moves: number;
    links: Chain['links'];
}

/** For one player: from the end back, the first position of the last run won statically, and its proof. */
const firstWin = (game: Game, player: 1 | 2): Win | null => {
    const { n, owner, time, length } = replay(game);
    const { solver, cell } = boardOf(n);
    const s = new Uint8Array(solver.region.size).fill(RED);
    let found: Win | null = null;
    for (let k = length; k >= 0; k--) {
        const empties: number[] = [];
        for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) {
            const board = x - 1 + (y - 1) * n;
            const i = cell(x, y, player === 2);
            s[i] = owner[board] && time[board] < k ? (owner[board] === player ? RED : BLUE) : EMPTY;
            if (s[i] === EMPTY) empties.push(i);
        }
        // Move k is Red's if k is even.
        const links = proof(solver, s, empties, k % 2 === player - 1);
        if (!links) break;
        found = { moves: length - k, links };
    }
    return found;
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
    const byOutcome: Record<string, { games: number; won: number }> = {};
    const before: Record<number, number> = {};
    const templates: Record<string, number> = {};
    let won = 0;
    let done = 0;
    const started = Date.now();
    const parts = Array.from({ length: WORKERS }, (_, w) => games.filter((_, i) => i % WORKERS === w));
    parts.forEach(part => new Worker(__filename, { workerData: part }).on('message', ({ outcome, result }: { outcome: string; result: Win | null }) => {
        const counts = byOutcome[outcome] ??= { games: 0, won: 0 };
        counts.games++;
        if (result) {
            won++;
            counts.won++;
            before[result.moves] = (before[result.moves] ?? 0) + 1;
            for (const id of new Set(result.links.flatMap(({ pattern }) => [pattern, ladderOf.get(pattern) ?? []].flat()))) templates[id] = (templates[id] ?? 0) + 1;
        }
        if (++done % 1000 === 0) console.log(`${done} / ${games.length}, ${won} won statically, ${Math.round((Date.now() - started) / 1000)} s`);
        if (done < games.length) return;
        const sorted = Object.fromEntries(Object.entries(templates).sort((a, b) => b[1] - a[1]));
        writeFileSync(`src/templates/data/static-wins${humans ? '-humans' : ''}.json`,
            `${JSON.stringify({ source: source.split('/').pop(), games: games.length, won, byOutcome, movesBeforeEnd: before, templates: sorted }, null, 1)}\n`);
        process.exit(0);
    }));
} else {
    for (const game of workerData as Game[]) {
        const winner = game.winner === 'red' ? 1 : 2;
        const result = firstWin(game, winner) ?? (game.outcome === 'time' ? firstWin(game, winner === 1 ? 2 : 1) : null);
        parentPort!.postMessage({ outcome: game.outcome, result });
    }
}
