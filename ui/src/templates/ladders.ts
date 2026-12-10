/*
 * Ladder escapes, as links for the chain finder.
 *
 * A catalogue escape marks with + the column a ladder enters. Its proof positions add the ladder
 * stone on row k in the column before (the escape's ladder stone), the cells below it in its column
 * (where Blue blocks, and below), and the cells below row k-1 in the k-2 columns behind it (on
 * the 4th row, see below). Blue
 * moves first; Red connects the ladder stone.
 *
 * Why a ladder of any length into a proven escape connects (Solver.ladderLinks):
 *   - On the 2nd row, if Blue does not play the cell below and ahead of the ladder stone, Red
 *     plays it and touches the edge. If Blue does, Red pushes one column on and the ladder is one
 *     shorter.
 *   - On the 3rd row, Blue can also drop the ladder: play the 1st row cell under the block. Red
 *     then plays the block, Blue must take the 1st row cell behind it, and Red pushes on the 2nd
 *     row, with the 3rd row above empty. Any other Blue move lets Red connect within the ladder
 *     stone's column, the next column and the 1st row cell behind (test-solver.ts checks it). So
 *     the proof positions of a 3rd row escape are a 3rd row ladder stone in the escape's ladder
 *     stone's column and in the column before, and a 2nd row ladder stone in the column before,
 *     with the 3rd row above it empty: Blue's drops closer to the escape happen inside the first
 *     two, and a drop further away reaches the third. A 2nd row ladder that reaches the escape's
 *     own column is not enough: there Red may need to climb back to the 3rd row earlier.
 *   - On the 4th row, Selinger's theorem 8 (hexwiki.net/index.php/Theory_of_ladder_escapes):
 *     an escape works at every distance if it works for ladders starting 0 to 6 columns before
 *     the escape's ladder stone, with the cells of his L_4 empty: those are the proof positions.
 *     L_4 is the columns between, the cells below the stone, rows 1-2 of the column behind it
 *     and row 1 of the one behind that.
 *   - On the 5th row, Blue can drop the ladder in more ways and there is no such theorem. These
 *     escapes are links only for ladders that start at most REACH columns before the escape's
 *     ladder stone: each such start is a proof position, so the proof covers every drop.
 */

import type { Card } from './cards.js';
import { type Hex, hexKey } from './geometry.js';
import { BLUE, clear, EDGE, EMPTY, type Goal, type Pattern, RED, Region } from './solver.js';
import { positionFromHexboard } from './template.js';

const ROWS = [2, 3, 4, 5];
/** How many columns before the escape's ladder stone a ladder on row 5 may start. */
const REACH = 2;

export interface Escape {
    region: Region;
    /** The proof positions: Blue to move, Red connects the ladder stone. `ladder`: the ladder's earlier stones. */
    arrivals: { start: Uint8Array; goal: Goal; ladder: { red: Hex[]; blue: Hex[] } }[];
    /** The arrivals the player defends: the longest ladder, and on the 3rd row the 2nd row one. */
    drills: number[];
    /** The diagram's own cells, those the minimality proofs test. */
    own: number[];
    /** For each stone marked ↓, by index: the cells of the path that grounds it in the proof. */
    paths: Map<number, number[]>;
    pattern: Pattern;
}

const add = (h: Hex, k: number, v: Hex): Hex => ({ c: h.c + k * v.c, r: h.r + k * v.r });

/** A ladder escape card's proof positions and pattern, or null if it is not one the solver uses. */
export const escapeOf = (card: Card): Escape | null => {
    if (card.category !== 'Ladder escapes') return null;
    const position = positionFromHexboard(card.hexboard);
    const plus = position.hexes.filter(h => position.labels.get(hexKey(h)) === '+');
    const row = plus.length;
    if (!ROWS.includes(row) || plus.some(h => h.c + h.r !== plus[0].c + plus[0].r || h.r > row)) return null;
    return ladderEnd(card, position, add(plus.find(h => h.r === row)!, 1, STEP), row, []);
};

/**
 * A switchback card as the end of a ladder of any length: its A is the ladder stone, on row 2
 * or 3, and the ladder turns at its B, back over the ladder (Solver.ladderLinks). A 3rd row
 * ladder that Blue dropped turns one row lower, at the cell under B: Red connects A, B or that
 * cell. Blue's moves on the way back are one cell, `pass`, outside the board: Red never plays
 * it, and Blue playing it spoils the way back.
 */
export const turnOf = (card: Card): Escape | null => {
    if (card.category !== 'Switchbacks' || card.kind !== 'pivot') return null;
    const position = positionFromHexboard(card.hexboard);
    const labelled = (label: string) => position.hexes.find(h => position.labels.get(hexKey(h)) === label)!;
    const [stone, b] = [labelled('A'), labelled('B')];
    if (![2, 3].includes(stone.r) || position.blue.length) return null;
    return ladderEnd(card, position, stone, stone.r, stone.r === 3 ? [b, add(b, 1, { c: 0, r: -1 })] : [b]);
};

const STEP = { c: -1, r: 0 }, DOWN = { c: 1, r: -1 };
/** A pass cell, far from every board. */
export const PASS = { c: 100, r: 3 };

const ladderEnd = (card: Card, position: ReturnType<typeof positionFromHexboard>, stone: Hex, row: number, turn: Hex[]): Escape | null => {
    const step = STEP, down = DOWN;
    // Cell (m, r): row r, m columns before the escape's ladder stone.
    const cell = (m: number, r: number) => add(add(stone, m, step), row - r, down);
    const rows = (n: number) => Array.from({ length: n }, (_, k) => k + 1);
    const column = (m: number) => rows(row).map(r => cell(m, r));
    // What a ladder stone m columns before needs empty (Solver.ladderLinks): the columns between,
    // the cells below it, and the cells below row k-1 in the k-2 columns behind it.
    const behind = (b: number) => row === 4 ? row - 1 - b : row - 2;
    const needs = (m: number) => [
        ...rows(m).flatMap(i => column(i - 1)),
        ...rows(row - 1).map(r => cell(m, r)),
        ...rows(row - 2).flatMap(b => rows(behind(b)).map(r => cell(m + b, r))),
    ];
    const ladders = row === 3 ? [0, 1] : row === 2 ? [0] : rows((row === 4 ? 6 : REACH) + 1).map(m => m - 1);
    const positions = ladders.map(m => ({ red: [cell(m, row)], empty: needs(m) }));
    if (row === 3) positions.push({ red: [cell(1, 2), cell(2, 2)], empty: [...column(0), ...column(1), cell(2, 3)] });
    const window = [...new Map(positions.flatMap(p => [...p.red, ...p.empty]).map(h => [hexKey(h), h])).values()];
    // A stone marked ↓ touches the edge outside the diagram: through red cells, for the proof.
    const outside = new Set([...position.hexes, ...window].map(hexKey));
    const grounded = position.red.filter(h => position.labels.get(hexKey(h)) === '↓');
    const paths = grounded.map(h => pathDown(h, outside, stone.c + stone.r));
    const drawn = new Set(position.hexes.map(hexKey));
    // An escape's ladder arrives from outside its diagram; a switchback's arrives on it.
    if (paths.some(path => path === null) || !turn.length && window.some(h => drawn.has(hexKey(h)))) return null;
    const ground = paths.flat() as Hex[];
    const region = new Region([...position.region, ...window, ...ground, ...turn, ...turn.length ? [PASS] : []], true);
    const at = (h: Hex) => region.at(h)!;
    const base = new Uint8Array(region.size);
    for (const h of [...position.red, ...ground]) base[at(h)] = RED;
    for (const h of [...position.blue, ...window.filter(h => !drawn.has(hexKey(h)))]) base[at(h)] = BLUE;
    const arrivals = positions.map(({ red, empty }) => {
        const start = base.slice();
        for (const h of empty) start[at(h)] = EMPTY;
        for (const h of red) start[at(h)] = RED;
        // Red pushed along the ladder's row, Blue blocking one row below.
        const last = red.at(-1)!;
        const behind = [1, 2].map(k => add(last, k, step));
        const ladder = { red: behind, blue: behind.map(h => add(h, 1, down)) };
        // The way back from each turn, as far as it is on the board.
        const back = (b: Hex) => rows(row + 2).flatMap(k => [add(b, k, step), add(add(b, k - 1, step), 1, { c: down.c + step.c, r: down.r })])
            .map(h => region.at(h)).filter(i => i !== undefined && start[i] === EMPTY) as number[];
        const turns = turn.map(b => [at(b), EDGE, ...[region.at(PASS)!, ...back(b)].map(clear)]);
        return { start, goal: [[at(red[0]), EDGE], ...turns] as Goal, ladder };
    });
    const stones = new Set([...position.red, ...position.blue, ...ground].map(hexKey));
    return {
        region,
        arrivals,
        drills: [ladders.length - 1, ...positions.length > ladders.length ? [ladders.length] : []],
        own: position.region.map(at),
        paths: new Map(grounded.map((h, k) => [at(h), paths[k]!.map(at)])),
        pattern: {
            id: card.id,
            red: [stone],
            helpers: position.red.filter(h => hexKey(h) !== hexKey(stone)),
            carrier: [...position.region, ...needs(0), ...turn].filter(h => !stones.has(hexKey(h))),
            edge: true,
            ladder: { row, step, down, reach: row === 5 ? REACH : Infinity },
            grounded,
            ...turn.length ? { turn } : {},
        },
    };
};

/**
 * The shortest way from a stone to the 1st row, if any: through cells next to no cell in `taken`
 * that the stone is not next to, so that the proof gains no red neighbour, and ahead of the column
 * `after`, whose cells a longer ladder may need.
 */
const neighbours = (h: Hex): Hex[] => [[0, -1], [1, -1], [-1, 0], [1, 0], [0, 1], [-1, 1]].map(([dc, dr]) => ({ c: h.c + dc, r: h.r + dr }));
const pathDown = (from: Hex, taken: Set<string>, after: number): Hex[] | null => {
    const previous = new Map<string, Hex | null>([[hexKey(from), null]]);
    const touched = new Set([from, ...neighbours(from)].map(hexKey));
    const queue = [from];
    for (const h of queue) {
        if (h.r === 1) {
            const path: Hex[] = [];
            for (let at: Hex | null = h; at && hexKey(at) !== hexKey(from); at = previous.get(hexKey(at))!) path.unshift(at);
            return path;
        }
        for (const next of neighbours(h)) {
            if (next.r < 1 || next.r > from.r || next.c + next.r <= after || next.c + next.r > from.c + from.r + 8 || previous.has(hexKey(next))) continue;
            if (taken.has(hexKey(next)) || neighbours(next).some(n => taken.has(hexKey(n)) && !touched.has(hexKey(n)))) continue;
            previous.set(hexKey(next), h);
            queue.push(next);
        }
    }
    return null;
};
