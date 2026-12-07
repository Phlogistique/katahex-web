/*
 * A position from a HexWiki diagram, in the trainer's coordinates: the cells in play, the stones,
 * and what Red wants to connect.
 */

import { fromDiagram, type Hex, hexKey } from './geometry.js';
import { parseHexboard } from './hexboard.js';
import { BLUE, EDGE, type Goal, type Pattern, RED, Region } from './solver.js';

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

/** What Red has to connect, as the solver's goal over a region of the position. */
export const goalOf = (position: Position, region: Region): Goal => {
    const terminals = position.terminals.map(h => region.at(h)!);
    if (!position.edge) return [terminals];
    return position.anyOf ? terminals.map(t => [t, EDGE]) : [[...terminals, EDGE]];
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
