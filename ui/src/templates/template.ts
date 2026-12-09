/*
 * A position from a HexWiki diagram, in the trainer's coordinates: the cells in play, the stones,
 * and what Red wants to connect.
 */

import { EDGE_SYMMETRIES, fromDiagram, type Hex, hexKey, mirror } from './geometry.js';
import { parseHexboard } from './hexboard.js';
import { BLUE, clear, EDGE, type Goal, type Pattern, RED, Region } from './solver.js';

export interface Position {
    /** Every visible cell: the region, plus shaded cells, which Blue may own. */
    hexes: Hex[];
    /** The cells in play: visible and not shaded grey. */
    region: Hex[];
    red: Hex[];
    blue: Hex[];
    edge: boolean;
    /** Labels from the diagram, by `hexKey`. */
    labels: Map<string, string>;
    /** Shading colours from the diagram, by `hexKey`. */
    shades: Map<string, string>;
    /**
     * Red's stones to connect: those marked with an arrow, or else all of them. In an edge
     * template, several arrows mean that any one of those stones reaching the edge is enough.
     */
    terminals: Hex[];
    /** Several stones carry an arrow. */
    anyOf: boolean;
}

export const positionFromHexboard = (tag: string): Position => {
    const diagram = parseHexboard(tag);
    const hexes: Hex[] = [];
    const region: Hex[] = [];
    const red: Hex[] = [];
    const blue: Hex[] = [];
    const arrows: Hex[] = [];
    const labels = new Map<string, string>();
    const shades = new Map<string, string>();
    for (const cell of diagram.cells.values()) {
        const h = fromDiagram(cell.x, cell.y, diagram.rows);
        hexes.push(h);
        if (cell.shade !== 'gray') region.push(h);
        if (cell.stone === 'R') red.push(h);
        if (cell.stone === 'B') blue.push(h);
        if (cell.label) labels.set(hexKey(h), cell.label);
        if (cell.shade) shades.set(hexKey(h), cell.shade);
        if (cell.stone === 'R' && cell.label && /[↑↗↘↓↙↖→←]/.test(cell.label)) arrows.push(h);
    }
    return {
        hexes,
        region,
        red,
        blue,
        edge: diagram.edges.has('bottom'),
        labels,
        shades,
        terminals: arrows.length ? arrows : red,
        anyOf: arrows.length > 1,
    };
};

/** A ladder creation template's ladders: for each arrow, the arrowed cells, down the column the ladder enters. */
export const laddersOf = (position: Position) => ['→', '←']
    .map(arrow => ({ arrow, cells: position.region.filter(h => position.labels.get(hexKey(h)) === arrow) }))
    .filter(ladder => ladder.cells.length);

/**
 * The cells that Selinger's ladder pattern L_k needs empty, for a ladder stone on row k going
 * right ("Theory of ladder escapes" on HexWiki): the triangle under the stone, and on the 5th row
 * three more cells to its left. There is no ladder above the 5th row.
 */
const ladderPattern = (row: number): Hex[] => {
    const cells: Hex[] = [];
    for (let d = 1; d < row; d++) for (let c = row === 5 && d > 1 ? 0 : 1; c <= d; c++) cells.push({ c, r: -d });
    return cells;
};

/** For a stone on row 2, 3 or 4, the edge template that connects it (II, ziggurat, IV1a), as its other cells, in both orientations. */
const THREATS: Record<number, string> = {
    2: 'size="2x2" edges="bottom" visible="-a1" contents="R b1"',
    3: 'size="3x4" edges="bottom" visible="area(c1,a3,d3,d1)" contents="R c1"',
    4: 'size="4x7" edges="bottom" visible="area(e1,c2,a4,g4,g2,f1)" contents="R e1"',
};
const threatsOf = (row: number): Hex[][] => {
    if (row === 1) return [[]];
    const { region, red: [stone] } = positionFromHexboard(THREATS[row]);
    return EDGE_SYMMETRIES.map(t => region.filter(h => hexKey(h) !== hexKey(stone))
        .map(h => ({ c: t(h).c - t(stone).c, r: t(h).r - t(stone).r })));
};

/**
 * Red's goal alternatives that end in a ladder on one side: `stones` joined to a red stone A on
 * an arrowed cell of row k, with Blue to move, and A either
 *   - a ladder stone: the cells of L_k under A are not Blue's; or the same for a stone just before
 *     an arrowed cell of its row, with that cell and the arrowed cells below it not Blue's either
 *     (the diagrams marked (a) are L_k, followed by an empty column);
 *   - or one push away from it, just outside the diagram: Red threatens to connect by the cell
 *     below A on the far side from the ladder (II, ziggurat or IV1a there), and once Blue answers,
 *     pushes to the next cell, where L_k lies on the diagram's cells and on cells beyond its arrowed
 *     column. This lets Red get the ladder when Blue blocks under A first.
 */
const ladderGoals = (position: Position, region: Region, cells: Hex[], arrow: string, stones: number[]): Goal => {
    const turn = arrow === '→' ? (h: Hex) => h : mirror;
    const at = (h: Hex, d: Hex) => ({ c: h.c + turn(d).c, r: h.r + turn(d).r });
    const visible = new Set(position.hexes.map(hexKey));
    const inside = (hexes: Hex[]) => hexes.every(h => region.at(h) !== undefined);
    const clearOf = (hexes: Hex[]) => hexes.map(h => clear(region.at(h)!));
    const goal: Goal = [];
    for (const a of cells.filter(h => h.r >= 2 && h.r <= 5)) {
        const pattern = ladderPattern(a.r);
        const red = [...stones, region.at(a)!];
        const column = Array.from({ length: a.r }, (_, d) => at(a, { c: d, r: -d }));
        for (const [stone, ahead] of [[a, []], [at(a, { c: -1, r: 0 }), column]]) {
            const under = [...pattern.map(d => at(stone, d)), ...ahead];
            if (inside([stone, ...under])) goal.push([...stones, region.at(stone)!, ...clearOf(under)]);
        }
        const next = at(a, { c: 1, r: 0 });
        if (visible.has(hexKey(next))) continue;
        // The cells of L_k on the pushed stone's own column lie beyond the arrowed column: outside the diagram, they count as empty.
        const beyond = pattern.map(d => at(next, d)).filter((h, k) => visible.has(hexKey(h)) || pattern[k].c + pattern[k].r !== 0);
        if (!inside(beyond)) continue;
        const back = at(a, { c: 0, r: -1 });
        for (const threat of threatsOf(a.r - 1)) {
            const carrier = [back, ...threat.map(d => ({ c: back.c + d.c, r: back.r + d.r }))];
            if (inside(carrier) && !carrier.some(h => beyond.some(b => hexKey(b) === hexKey(h)))) goal.push([...red, ...clearOf([...carrier, ...beyond])]);
        }
    }
    return goal;
};

/**
 * What Red has to connect, as the solver's goal over a region of the position. In a ladder
 * creation template a ladder will do instead (see `ladderGoals`); `side` picks which of its
 * ladders, since Red may choose.
 */
export const goalOf = (position: Position, region: Region, side = 0): Goal => {
    const terminals = position.terminals.map(h => region.at(h)!);
    if (!position.edge) return [terminals];
    const ladder = laddersOf(position)[side];
    const sets = position.anyOf ? terminals.map(t => [t]) : [terminals];
    const goal = sets.flatMap(stones => [[...stones, EDGE], ...ladder ? ladderGoals(position, region, ladder.cells, ladder.arrow, stones) : []]);
    return [...new Map(goal.map(alternative => [alternative.join(), alternative])).values()];
};

/** The region, its starting state, and the goal: the terminals joined, with the edge if any. */
export const problemOf = (position: Position) => {
    const region = new Region(position.region, position.edge);
    const state = new Uint8Array(region.size);
    for (const h of position.red) if (region.at(h) !== undefined) state[region.at(h)!] = RED;
    for (const h of position.blue) if (region.at(h) !== undefined) state[region.at(h)!] = BLUE;
    return { region, state, goal: goalOf(position, region) };
};

/** A template as a library entry for the solver's chain finder. */
export const patternOf = (id: string, position: Position): Pattern => {
    const stones = new Set([...position.red, ...position.blue].map(hexKey));
    const terminals = new Set(position.terminals.map(hexKey));
    return {
        id,
        red: position.terminals,
        helpers: position.red.filter(h => !terminals.has(hexKey(h))),
        carrier: position.region.filter(h => !stones.has(hexKey(h))),
        edge: position.edge,
    };
};
