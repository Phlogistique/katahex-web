/*
 * Static wins of PlayHex games: positions the solver's static rules prove won, on the whole board,
 * with Red's top edge as a row of red stones above it. The rules are those the solver applies at
 * each position before searching (`evaluate` in solver.ts):
 *   - the player is connected, or chained to both edges by links whose carriers do not overlap;
 *   - with the player to move: some move makes such a chain;
 *   - with the opponent to move: every opponent move leaves a move that makes such a chain (the
 *     moves that do, with their carriers, have no cell in common: the opponent's mustplay is empty).
 * Moves and cells are in PlayHex's notation: Red joins the rows 1 and n, Blue the columns a and n.
 */
import { allPatterns } from './engine.js';
import { type Hex } from './geometry.js';
import { BLUE, type Chain, EDGE, EMPTY, RED, Region, Solver } from './solver.js';

const MAX_LINKS = 8;

/** A link of a proof: its pattern, its carrier, the move that makes its threat if any, and an OR link's threats. */
export interface ProofLink {
    pattern: string;
    carrier: string[];
    move?: string;
    threats?: string[][];
    /** A ladder link's creation template, if the ladder starts from one. */
    creation?: string;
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

/** PlayHex's cell names: column letters from a, then the row from 1. */
export const column = (letters: string) => [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 96, 0);
export const cellName = (x: number, y: number) => {
    let letters = '';
    for (let c = x; c > 0; c = Math.floor((c - 1) / 26)) letters = String.fromCharCode(97 + (c - 1) % 26) + letters;
    return `${letters}${y}`;
};

export const NEVER = 1 << 30;

/** For each cell (x + y * n, from 0): who owns it after the moves (1 Red, 2 Blue), and the move that filled it, NEVER if none. */
export const replay = (n: number, moves: string[]) => {
    const owner = new Uint8Array(n * n);
    const time = new Int32Array(n * n).fill(NEVER);
    moves.forEach((move, i) => {
        if (move === 'swap-pieces') {
            // Red's first stone becomes Blue's, mirrored across the long diagonal.
            const cell = owner.findIndex(o => o !== 0);
            const [x, y] = [cell % n, Math.floor(cell / n)];
            owner[cell] = 0;
            time[cell] = NEVER;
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
    return { owner, time };
};

type Link = Chain['links'][number] & { move?: number };

/** The proof's links if the player wins by the static rules, else null. */
const proof = (solver: Solver, s: Uint8Array, empties: number[], toMove: boolean): Link[] | null => {
    const chain = solver.connection(s, MAX_LINKS);
    if (chain) return chain.links;
    let must = new Set(empties);
    const links: Link[] = [];
    for (const m of empties) {
        s[m] = RED;
        const threat = solver.connection(s, MAX_LINKS);
        s[m] = EMPTY;
        if (!threat) continue;
        const moved = threat.links.map(link => ({ ...link, move: m }));
        if (toMove) return moved;
        const fewer = new Set([m, ...threat.carrier].filter(i => must.has(i)));
        if (fewer.size === must.size) continue;
        must = fewer;
        links.push(...moved);
        if (!must.size) return links;
    }
    return null;
};

/** For a game on a board of size n: the player's static proof after k moves, as a function of k, null if there is none. */
export const staticProof = (n: number, moves: string[], player: 'red' | 'blue') => {
    const { owner, time } = replay(n, moves);
    const { solver, cell } = boardOf(n);
    const blue = player === 'blue';
    const names = (cells: number[]) => cells.filter(i => i < n * n)
        .map(i => blue ? cellName(Math.floor(i / n) + 1, i % n + 1) : cellName(i % n + 1, Math.floor(i / n) + 1));
    const s = new Uint8Array(solver.region.size).fill(RED);
    return (k: number): ProofLink[] | null => {
        const empties: number[] = [];
        for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) {
            const board = x - 1 + (y - 1) * n;
            const i = cell(x, y, blue);
            s[i] = owner[board] && time[board] < k ? (owner[board] === (blue ? 2 : 1) ? RED : BLUE) : EMPTY;
            if (s[i] === EMPTY) empties.push(i);
        }
        // Move k is Red's if k is even.
        const links = proof(solver, s, empties, k % 2 === (blue ? 1 : 0));
        return links && links.map(({ pattern, carrier, move, threats, creation }) => ({
            pattern, carrier: names(carrier), ...creation ? { creation } : {},
            ...move === undefined ? {} : { move: names([move])[0] },
            ...threats ? { threats: threats.map(names) } : {},
        }));
    };
};
