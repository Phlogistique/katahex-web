/*
 * Ladder escapes, as links for the chain finder.
 *
 * A catalogue escape marks with + the column a ladder enters. Its proof position adds the ladder
 * stone on row k in the column before, the cells below it in its column (where Blue blocks, and
 * below), and for k = 3 the 1st row cell behind them. Blue moves first; Red connects that stone.
 *
 * Why a ladder of any length into a proven escape connects (Solver.ladderLinks):
 *   - On the 2nd row, if Blue does not play the cell below and ahead of the ladder stone, Red
 *     plays it and touches the edge. If Blue does, Red pushes one column on and the ladder is one
 *     shorter.
 *   - On the 3rd row, Blue can also play the 1st row cell under that block. Red then plays the
 *     block, Blue must take the 1st row cell behind it, and Red pushes on the 2nd row: a 2nd row
 *     ladder, one column further on. Any other Blue move lets Red connect within the ladder stone's
 *     column, the next column and the 1st row cell behind (test-solver.ts checks it). So a 3rd row
 *     escape must also stop a 2nd row ladder arriving in its ladder stone's column, with Blue on
 *     the 1st row cell behind: its second proof position.
 */

import type { Card } from './cards.js';
import { type Hex, hexKey } from './geometry.js';
import { BLUE, EDGE, type Goal, type Pattern, RED, Region } from './solver.js';
import { positionFromHexboard } from './template.js';

/** The ladder rows whose escapes are links: on higher rows Blue has more ways to drop the ladder. */
const ROWS = [2, 3];

export interface Escape {
    region: Region;
    /** A proof position for each row in `pattern.ladder.rows`: Blue to move, Red connects the ladder stone. */
    arrivals: { start: Uint8Array; goal: Goal }[];
    /** The diagram's own cells, those the minimality proofs test. */
    own: number[];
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
    const step = { c: -1, r: 0 }, down = { c: 1, r: -1 };
    const stone = add(plus.find(h => h.r === row)!, 1, step);
    const added = [stone, ...Array.from({ length: row - 1 }, (_, k) => add(stone, k + 1, down))];
    const behind = row === 3 ? [add(add(stone, 1, step), 2, down)] : [];
    added.push(...behind);
    // A stone marked ↓ touches the edge outside the diagram: through red cells, for the proof.
    const outside = new Set([...position.hexes, ...added].map(hexKey));
    const grounded = position.red.filter(h => position.labels.get(hexKey(h)) === '↓');
    const paths = grounded.map(h => pathDown(h, outside));
    if (paths.some(path => path === null) || added.some(h => position.hexes.some(o => hexKey(o) === hexKey(h)))) return null;
    const ground = paths.flat() as Hex[];
    const region = new Region([...position.region, ...added, ...ground], true);
    const at = (h: Hex) => region.at(h)!;
    const base = new Uint8Array(region.size);
    for (const h of [...position.red, ...ground]) base[at(h)] = RED;
    for (const h of position.blue) if (region.at(h) !== undefined) base[at(h)] = BLUE;
    const arrivals = ROWS.filter(j => j <= row).reverse().map(j => {
        const start = base.slice();
        const ladder = add(stone, row - j, down);
        start[at(ladder)] = RED;
        if (j < row) behind.forEach(h => start[at(h)] = BLUE);
        return { start, goal: [[at(ladder), EDGE]] };
    });
    const stones = new Set([...position.red, ...position.blue, ...ground].map(hexKey));
    return {
        region,
        arrivals,
        own: position.region.map(at),
        pattern: {
            id: card.id,
            red: [stone],
            helpers: position.red,
            carrier: [...position.region, ...added.slice(1)].filter(h => !stones.has(hexKey(h))),
            edge: true,
            ladder: { row, rows: ROWS.filter(j => j <= row).reverse(), step, down },
            grounded,
        },
    };
};

/** The shortest way from a stone down to the 1st row through cells not in `taken`, if any. */
const pathDown = (from: Hex, taken: Set<string>): Hex[] | null => {
    let paths: Hex[][] = [[]];
    for (let r = from.r - 1; r >= 1; r--) {
        paths = paths.flatMap(path => {
            const last = path.at(-1) ?? from;
            return [{ c: last.c, r }, { c: last.c + 1, r }].filter(h => !taken.has(hexKey(h))).map(h => [...path, h]);
        });
    }
    return paths[0] ?? null;
};
