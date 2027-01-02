/*
 * Ladder escapes, as links for the chain finder, in the convention of Selinger's "Theory of
 * ladder escapes" (HexWiki).
 *
 * An escape's claim names its + cells: a column of k cells from the edge up. A ladder on row k
 * reaches the escape when its stone stands on the top + cell (Selinger's L_k + P); with n empty
 * columns of height k in between, it is n columns before (L_k + n + P). The ladder stone needs
 * the empty cells of Selinger's L_k (`L_K` in solver.ts): the cells below it in its column (where
 * Blue blocks, and below), and some in the columns behind it. Blue moves first; Red connects the
 * ladder stone. P is a row k escape if Red does so for every n.
 *
 * Selinger's theorems reduce every n to a few proof positions:
 *   - row 2, theorem 1: n = 0;
 *   - row 3, theorem 5: n = 0 and 1;
 *   - row 4, theorem 8: n = 0 to 6;
 *   - row 5, theorem 11 with the claim's `shift` s (theorem 9 if s = 0): 5th row ladders at n = 0
 *     to s + 2, and lower ladders, with the + cells above their row removed (Blue's): a 4th row
 *     one at n = s and s + 1, a 3rd and a 2nd row one at n = s. The columns between such a ladder
 *     and the + column keep the escape's height.
 * Solver.escapeLinks then joins a ladder stone at any distance to the edge.
 *
 * A switchback takes the same ladder, and Red may also turn it back: join B to the edge, the cell
 * two rows above the ladder and two columns ahead of its stone, while the two cells between them
 * (the gap) are not Blue's, or after the ladder back's first push: Blue has the gap's lower cell,
 * Red the upper one. A ladder then runs back from B along the ladder's own stones. The columns in
 * between are k + 2 high. Selinger's theorems 12 and 13 reduce every n to n = 0 on row
 * 2, and to n = 0 and 1 on row 3: notes/switchback-step.cpp checks their induction steps.
 */

import type { Card } from './cards.js';
import { add, type Hex, hexKey } from './geometry.js';
import { BLUE, clear, EDGE, EMPTY, type Goal, L_K, type Pattern, RED, Region } from './solver.js';
import { hexOf, type Position, positionFromHexboard, positionOf } from './template.js';

const ROWS = [2, 3, 4, 5];

interface Arrival {
    start: Uint8Array;
    goal: Goal;
    ladder: { red: Hex[]; blue: Hex[] };
    /** For a switchback: the positions after each push to the + column, if Blue blocks. Red wins them by the theorems. */
    pushed?: Uint8Array[];
}

export interface Escape {
    region: Region;
    /** The proof positions: Blue to move, Red connects the ladder stone. `ladder`: the ladder's earlier stones. */
    arrivals: Arrival[];
    /** The arrivals the player defends, in order: the ladder stone on the top + cell, then the longest ladder on the escape's row. */
    drills: number[];
    /** A switchback's ladders by their distance before the + column: the player defends one of them. */
    distances?: Arrival[];
    /** The diagram's own cells but the + cells, which are the ladder's: those the minimality proofs test. */
    own: number[];
    /** For each stone marked ↓, by index: the cells of the path that grounds it in the proof. */
    paths: Map<number, number[]>;
    pattern: Extract<Pattern, { kind: 'escape' }>;
    /** A switchback's pattern instead: Red connects the ladder stone, or plays B and connects it. */
    pivot?: Pattern;
}

/** A ladder escape card's proof positions and pattern, or null if it is not one the solver uses. */
export const escapeOf = (card: Card): Escape | null => {
    const [claim] = card.claims;
    if (!claim || !('escape' in claim)) return null;
    const position = positionFromHexboard(card.hexboard);
    const named = (names: string[]) => names.map(name => hexOf(position, name));
    return escapeIn(card.id, position, named(claim.escape), named(claim.grounded ?? []), claim.shift ?? 0, claim.switchback);
};

/** A diagram above Red's edge that shows these cells: their names, and its size, edges and visible cells. */
const boardOf = (hexes: Hex[]) => {
    const height = Math.max(...hexes.map(h => h.r)), left = Math.min(...hexes.map(h => h.c + h.r));
    const nameOf = (h: Hex) => `${String.fromCharCode(97 + h.c + h.r - left)}${height + 1 - h.r}`;
    const names = (list: Hex[]) => [...new Set(list.map(nameOf))].join(' ');
    return { nameOf, names, board: `size="${height}x26" edges="bottom" visible="${names(hexes)}"` };
};

/** The full runs of a foldback, by how many columns further left than in the diagram the ladder is. */
const foldbackRuns = ({ claims: [claim] }: Card) =>
    claim && 'connect' in claim && claim.distance !== undefined ? Array.from({ length: claim.distance + 1 }, (_, n) => `${n} back`) : [];

/**
 * The card with a full run as its diagram: the ladder has pushed twice, and a red stone on the 2nd
 * row behind it stops the ladder that runs back. Red connects the ladder stone to the edge.
 */
export const withFoldbackRun = (card: Card, code: string): Card => {
    const n = parseInt(code);
    const { region, red, blue, terminals: [diagram] } = positionOf(card);
    const column = (h: Hex) => h.c + h.r;
    const at = (x: number, r: number): Hex => ({ c: x - r, r });
    const k = diagram.r, x = column(diagram) - n;
    const span = (from: number, to: number, height: number) =>
        Array.from({ length: to - from + 1 }, (_, i) => Array.from({ length: height }, (_, r) => at(from + i, r + 1))).flat();
    const ladder = [at(x, k), at(x - 1, k), at(x - 2, k)];
    const escape = at(x - 5, 2);
    const stones = [...red.filter(h => hexKey(h) !== hexKey(diagram)), ...ladder, escape];
    const blocks = [...blue, at(x - 1, k - 1), at(x - 2, k - 1)];
    const empty = [...region.filter(h => column(h) > column(diagram)), ...span(x + 1, column(diagram), k + 1), ...span(x, x, k - 1), ...span(x - 5, x - 1, k - 2), at(x - 6, 1)];
    const { nameOf, names, board } = boardOf([...stones, ...blocks, ...empty]);
    return {
        ...card,
        kind: 'run',
        hexboard: `${board} contents="R ${names(stones)} B ${names(blocks)}"`,
        claims: [{ connect: [ladder.map(nameOf), 'edge'] }],
    };
};

/** The full runs of a switchback: the ladder's distance, then how many rows above its own the cap stands. */
const switchbackRuns = (card: Card) =>
    (escapeOf(card)?.distances ?? []).flatMap((_, m) => [1, 2].map(cap => `${m} ${cap}`));

/** The full runs a switchback or a foldback card draws from, or none for another card. */
export const ladderRuns = (card: Card) => [...switchbackRuns(card), ...foldbackRuns(card)];

/**
 * The card with a full run as its diagram: the ladder has pushed twice, from a stone below a red
 * cap, where the ladder back connects. Red connects the ladder stone to the edge.
 */
export const withSwitchbackRun = (card: Card, code: string): Card => {
    const [m, cap] = code.split(' ').map(Number);
    const position = positionFromHexboard(card.hexboard);
    const { region, distances } = escapeOf(card)!;
    const { ladder, start, goal: [[stone]] } = distances![m];
    const { c, r } = region.hexes[stone];
    // k columns behind the ladder stone, and up rows above it.
    const above = (k: number, up: number): Hex => ({ c: c - k - up, r: r + up });
    const top = above(3 - cap, cap);
    const red = [...position.red, region.hexes[stone], ...ladder.red, top];
    const empty = [...region.hexes.filter((_, i) => start[i] === EMPTY), ...[0, 1, 2].flatMap(k => [above(k, 1), ...k < 2 ? [above(k, 2)] : []]).filter(h => hexKey(h) !== hexKey(top))];
    const { nameOf, names, board } = boardOf([...red, ...ladder.blue, ...empty]);
    return {
        ...card,
        kind: 'run',
        hexboard: `${board} contents="R ${names(red)} B ${names(ladder.blue)}"`,
        claims: [{ connect: [[region.hexes[stone], ...ladder.red, top].map(nameOf), 'edge'] }],
    };
};

/** The escape of a diagram, given its + cells, its stones marked ↓ and its shift: see `escapeOf`. */
export const escapeIn = (id: string, position: Position, plus: Hex[], grounded: Hex[], shift: number, switchback?: number): Escape | null => {
    const row = plus.length, turns = switchback !== undefined, height = turns ? row + 2 : row;
    if (!ROWS.includes(row) || plus.some(h => h.c + h.r !== plus[0].c + plus[0].r || h.r > row)) return null;
    const step = { c: -1, r: 0 }, down = { c: 1, r: -1 };
    const stone = plus.find(h => h.r === row)!;
    // Cell (m, r): row r, m columns before the + column.
    const cell = (m: number, r: number) => add(add(stone, m, step), row - r, down);
    const rows = (n: number) => Array.from({ length: n }, (_, k) => k + 1);
    // What a ladder stone on row k, m columns before, needs empty (Solver.escapeLinks): the columns
    // between, and L_k. The window's other cells are Blue's: with k below the escape's row and
    // m = 0, the + cells above row k.
    const needs = (m: number, k = row) => [
        ...rows(m).flatMap(i => rows(height).map(r => cell(i - 1, r))),
        ...L_K[k].flatMap((n, b) => rows(n).map(r => cell(m + b, r))),
    ];
    const arrival = (k: number, m: number) => ({ red: cell(m, k), empty: needs(m, k) });
    const ladders = row === 2 ? [0] : row === 3 ? [0, 1] : rows(row === 4 ? 7 : shift + 3).map(m => m - 1);
    const proven = ladders.length;
    while (turns && ladders.length <= switchback) ladders.push(ladders.length);
    const positions = ladders.map(m => arrival(row, m));
    if (row === 5) positions.push(arrival(4, shift), arrival(4, shift + 1), arrival(3, shift), arrival(2, shift));
    const window = [...new Map(positions.flatMap(p => [p.red, ...p.empty]).map(h => [hexKey(h), h])).values()];
    // A stone marked ↓ touches the edge outside the diagram: through red cells, for the proof.
    const outside = new Set([...position.hexes, ...window].map(hexKey));
    const paths = grounded.map(h => pathDown(h, outside, stone.c + stone.r));
    // The pattern is open on the left: nothing of the diagram lies left of the + column.
    const diagram = new Set(position.hexes.map(hexKey));
    if (paths.some(path => path === null) || window.some(h => h.c + h.r < stone.c + stone.r && diagram.has(hexKey(h)))) return null;
    const ground = paths.flat() as Hex[];
    const region = new Region([...new Map([...position.region, ...window, ...ground].map(h => [hexKey(h), h])).values()], true);
    const at = (h: Hex) => region.at(h)!;
    const base = new Uint8Array(region.size);
    for (const h of [...position.red, ...ground]) base[at(h)] = RED;
    for (const h of [...position.blue, ...window]) if (region.at(h) !== undefined) base[at(h)] = BLUE;
    const isIn = (h: Hex) => region.at(h) !== undefined;
    // The two cells between a ladder stone m columns before the + column and B, then B.
    const turn = (m: number) => [cell(m - 1, row + 1), cell(m - 1, row + 2), cell(m - 2, row + 2)];
    if (turns && !turn(0).every(isIn)) return null;
    const all = positions.map(({ red, empty }, m): Arrival => {
        const start = base.slice();
        for (const h of empty) start[at(h)] = EMPTY;
        start[at(red)] = RED;
        // Red pushed along the ladder's row, Blue blocking one row below.
        const behind = [1, 2].map(k => add(red, k, step));
        const ladder = { red: behind, blue: behind.map(h => add(h, 1, down)) };
        const goal: Goal = [[at(red), EDGE]];
        if (!turns) return { start, goal, ladder };
        const [low, high, b] = turn(m).map(at);
        goal.push([b, EDGE, clear(low), clear(high)], [b, high, EDGE]);
        let after = start;
        const pushed = rows(m).map(k => {
            after = after.slice();
            after[at(cell(m - k + 1, row - 1))] = BLUE;
            after[at(cell(m - k, row))] = RED;
            return after;
        });
        return { start, goal, ladder, pushed };
    });
    const arrivals = turns ? all.slice(0, proven) : all;
    const stones = new Set([stone, ...position.red, ...position.blue, ...ground].map(hexKey));
    const carrier = [...position.region, ...needs(0)].filter(h => !stones.has(hexKey(h)));
    return {
        region,
        arrivals,
        ...turns ? { distances: all.slice(0, switchback + 1), pivot: { id, kind: 'pivot', red: [stone], helpers: position.red, carrier, edge: true, pivot: turn(0)[2], ladder: { row, step, down } } } : {},
        drills: [...new Set([0, ladders.length - 1])],
        own: position.region.filter(h => h.c + h.r !== stone.c + stone.r).map(at),
        paths: new Map(grounded.map((h, k) => [at(h), paths[k]!.map(at)])),
        pattern: {
            id,
            kind: 'escape',
            red: [stone],
            helpers: position.red,
            carrier,
            edge: true,
            ladder: { row, step, down },
            grounded,
        },
    };
};

/**
 * The obvious thing is geometry.ts's `neighbours`, but their order differs, and the order decides
 * which shortest path `pathDown` returns: the stored proofs of escapes with stones marked ↓ use it.
 */
const neighbours = (h: Hex): Hex[] => [[0, -1], [1, -1], [-1, 0], [1, 0], [0, 1], [-1, 1]].map(([dc, dr]) => ({ c: h.c + dc, r: h.r + dr }));

/**
 * The shortest way from a stone to the 1st row, if any: through cells next to no cell in `taken`
 * that the stone is not next to, so that the proof gains no red neighbour, and ahead of the column
 * `after`, whose cells a longer ladder may need.
 */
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
