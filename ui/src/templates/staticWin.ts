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
import { CARDS } from './cards.js';
import { allPatterns, ladderOf } from './engine.js';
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
    /** The templates an OR link's threats or a pivot's stone B join through. */
    parts?: string[];
}

/**
 * For a board of size n, the player's view with their edges at the bottom and top, in the
 * trainer's coordinates (geometry.ts): c = x + y, r = n - y + 1, and the row r = n + 1 above for
 * the top edge. Blue's view transposes the board. `cell(x, y, blue)`: a board cell's index.
 */
const boards = new Map<number, { solver: Solver; cell: (x: number, y: number, blue: boolean) => number }>();
export const boardOf = (n: number) => {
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

/** A chain of a proof, after the player's move if any. */
type Part = { move?: number; links: Chain['links'] };

/**
 * The proof's chains if the player wins by the static rules, else null: the chain, or with the
 * player to move the threat with the fewest links, or threats that empty the opponent's mustplay.
 */
export const proof = (solver: Solver, s: Uint8Array, empties: number[], toMove: boolean, chainOnly = false): Part[] | null => {
    const chain = solver.connection(s, MAX_LINKS);
    if (chain || chainOnly) return chain && [{ links: chain.links }];
    let must = new Set(empties);
    const parts: Part[] = [];
    for (const m of empties) {
        s[m] = RED;
        const threat = solver.connection(s, MAX_LINKS);
        s[m] = EMPTY;
        // Two moves that each connect outright are two common empty neighbours.
        if (!threat || !toMove && !threat.links.length && !solver.allows('double')) continue;
        if (toMove) {
            if (!parts.length || threat.links.length < parts[0].links.length) parts[0] = { move: m, links: threat.links };
            continue;
        }
        const fewer = new Set([m, ...threat.carrier].filter(i => must.has(i)));
        if (fewer.size === must.size) continue;
        must = fewer;
        parts.push({ move: m, links: threat.links });
        if (!must.size) return parts;
    }
    return toMove && parts.length ? parts : null;
};

let ranks: Map<string, number> | undefined;
/**
 * A pattern's place in the trainer's learning order, after every card if it has none, -1 for the
 * OR rule (its threats' templates count). Two common empty neighbours come just after edge
 * template II. A ladder link's escape also needs Selinger's ladder L_k of its row.
 */
const rankOf = (pattern: string) => {
    ranks ??= new Map([
        ...allPatterns().map(p => [p.id, CARDS.length] as const), ...CARDS.map((card, i) => [card.id, i] as const),
        ['or', -1], ['double', CARDS.findIndex(card => card.id === 'edge-ii') + 0.5],
    ]);
    return Math.max(ranks.get(pattern)!, ranks.get(ladderOf(pattern) ?? '') ?? -1);
};

/** The patterns of a proof's links, each with the templates inside it. */
const patternsOf = (parts: Part[]) => parts.flatMap(({ links }) => links.flatMap(link => [link.pattern, link.creation ?? [], link.parts ?? []].flat()));

/**
 * Whether proof a needs less than b: their patterns' places in the learning order, from the
 * latest, the first that differs earlier in a, or a's running out first.
 */
const needsLess = (a: Part[], b: Part[]) => {
    const [x, y] = [a, b].map(parts => patternsOf(parts).map(rankOf).filter(rank => rank >= 0).sort((p, q) => q - p));
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return i < y.length && x[i] < y[i];
    return x.length < y.length;
};

/**
 * For a game on a board of size n, the player's static proofs after k moves, as functions of k.
 * `wins`: whether there is one. `proof`: the one that needs the least (see `needsLess`), searched
 * by the latest card it may use, then without each card it uses (`needed`); and the same with each
 * set of its links that a template splits into, where it splits into them, replaced by that
 * template (`recognized`).
 */
export const staticProof = (n: number, moves: string[], player: 'red' | 'blue') => {
    const { owner, time } = replay(n, moves);
    const { solver, cell } = boardOf(n);
    const blue = player === 'blue';
    const names = (cells: number[]) => cells.filter(i => i < n * n)
        .map(i => blue ? cellName(Math.floor(i / n) + 1, i % n + 1) : cellName(i % n + 1, Math.floor(i / n) + 1));
    const s = new Uint8Array(solver.region.size).fill(RED);
    const at = (k: number) => {
        const empties: number[] = [];
        for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) {
            const board = x - 1 + (y - 1) * n;
            const i = cell(x, y, blue);
            s[i] = owner[board] && time[board] < k ? (owner[board] === (blue ? 2 : 1) ? RED : BLUE) : EMPTY;
            if (s[i] === EMPTY) empties.push(i);
        }
        // Move k is Red's if k is even.
        return (chainOnly?: boolean) => proof(solver, s, empties, k % 2 === (blue ? 1 : 0), chainOnly);
    };
    const linksOf = (parts: Part[]): ProofLink[] => parts.flatMap(({ move, links }) => links.map(({ pattern, carrier, threats, creation, parts }) => ({
        pattern, carrier: names(carrier), ...creation ? { creation } : {}, ...parts?.length ? { parts } : {},
        ...move === undefined ? {} : { move: names([move])[0] },
        ...threats ? { threats: threats.map(names) } : {},
    })));
    return {
        wins: (k: number) => at(k)() !== null,
        proof: (k: number) => {
            const find = at(k);
            let best = find();
            if (!best) return null;
            // A chain stays a chain: threats would take a chain search on every empty cell.
            const chained = best[0].move === undefined;
            const within = (allowed: (pattern: string) => boolean) => {
                solver.restrict(allowed, rankOf);
                return find(chained);
            };
            let [low, high] = [-1, CARDS.length];
            // No proof needs a card later than the first one found.
            const latest = Math.max(-1, ...patternsOf(best).map(rankOf));
            const found = within(pattern => rankOf(pattern) <= latest);
            if (found) [best, high] = [found, latest];
            while (low < high) {
                const middle = Math.floor((low + high) / 2);
                const found = within(pattern => rankOf(pattern) <= middle);
                if (found) [best, high] = [found, middle];
                else low = middle + 1;
            }
            // Then without each pattern it uses, latest first, and no later one, while that needs less.
            for (let less = true; less;) {
                const used = new Set(patternsOf(best));
                less = [...used].filter(p => rankOf(p) >= 0).sort((a, b) => rankOf(b) - rankOf(a)).some(p => {
                    const found = within(q => q !== p && (used.has(q) || rankOf(q) < rankOf(p)));
                    if (found && needsLess(found, best!)) best = found;
                    return best === found;
                });
            }
            solver.restrict();
            const recognized = best.map(({ move, links }) => {
                if (move !== undefined) s[move] = RED;
                const result = { move, links: solver.recompose(s, links) };
                if (move !== undefined) s[move] = EMPTY;
                return result;
            });
            return { needed: linksOf(best), recognized: linksOf(recognized) };
        },
    };
};
