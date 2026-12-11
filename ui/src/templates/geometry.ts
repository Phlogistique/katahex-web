/*
 * Hex cells for the trainer, in axial coordinates measured from Red's edge: `r` is the row, 1
 * for the cells that touch the edge, and the neighbours of (c, r) are (c±1, r), (c, r±1),
 * (c+1, r-1) and (c-1, r+1). Drawn with the edge at the bottom, a cell sits at x = c + r/2.
 */

export interface Hex {
    c: number;
    r: number;
}

/** A board edge other than Red's bottom one: Red's top edge, or one of Blue's. */
export type Side = 'top' | 'left' | 'right';

export const hexKey = (h: Hex) => `${h.c},${h.r}`;

export const NEIGHBOURS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];

export const neighbours = (h: Hex): Hex[] => NEIGHBOURS.map(([dc, dr]) => ({ c: h.c + dc, r: h.r + dr }));

/** A HexWiki cell, on a diagram of `rows` rows whose bottom row touches Red's edge. */
export const fromDiagram = (x: number, y: number, rows: number): Hex => ({ c: x + y, r: rows - y + 1 });

/** The reflection that keeps every cell on its row. */
export const mirror = (h: Hex): Hex => ({ c: -h.c - h.r, r: h.r });

/** A rotation by 60 degrees about cell (0, 0). */
const rotate = (h: Hex): Hex => ({ c: -h.r, r: h.c + h.r });

export type Transform = (h: Hex) => Hex;

/** What maps an edge pattern to an equivalent one: the identity and the mirror. */
export const EDGE_SYMMETRIES: Transform[] = [h => h, mirror];

/** The twelve symmetries of the hex grid, for patterns that involve no edge. */
export const ALL_SYMMETRIES: Transform[] = (() => {
    const result: Transform[] = [];
    for (let turns = 0; turns < 6; turns++) {
        const turn: Transform = h => {
            let out = h;
            for (let i = 0; i < turns; i++) out = rotate(out);
            return out;
        };
        result.push(turn, h => turn(mirror(h)));
    }
    return result;
})();
