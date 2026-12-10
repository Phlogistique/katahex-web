/*
 * A position from a HexWiki diagram, in the trainer's coordinates: the cells in play, the stones,
 * and, from a card's claim, what Red wants to connect.
 */

import type { Card } from './cards.js';
import { EDGE_SYMMETRIES, fromDiagram, type Hex, hexKey, mirror, type Side } from './geometry.js';
import { parseCellName, parseHexboard } from './hexboard.js';
import { BLUE, clear, EDGE, type Goal, L_K, type Pattern, RED, Region } from './solver.js';

export interface Position {
    /** Every visible cell: the region, plus shaded cells, which Blue may own. */
    hexes: Hex[];
    /** The cells in play: visible and not shaded grey. */
    region: Hex[];
    red: Hex[];
    blue: Hex[];
    /** Whether Red connects to the bottom edge: the claim's, or else whether the diagram shows it. */
    edge: boolean;
    rows: number;
    /** The diagram's other board edges, with the visible cells along them: only its drawing shows them. */
    sides: { side: Side; hexes: Hex[] }[];
    /** Labels from the diagram, by `hexKey`; arrows mark the claim's stones, if it has helpers. */
    labels: Map<string, string>;
    /** Shading colours from the diagram, by `hexKey`. */
    shades: Map<string, string>;
    /** Red's stones marked with an arrow in the diagram, by the side it points to: `up`, the side opposite the edge, or `down`. */
    up: Hex[];
    down: Hex[];
    /** Red's stones to connect, from the claim: all joined together, and to the edge if `edge`. */
    terminals: Hex[];
    /** The claim's groups of terminals, each joined outside the diagram. */
    joined: Hex[][];
    /** A pivot's cell, from the claim. */
    pivot?: Hex;
    /** A ladder creation template's ladders, from the claim: Red gets one, or both if there are two. */
    ladders: { arrow: string; cells: Hex[] }[];
}

/** The diagram alone: nothing to connect. */
export const positionFromHexboard = (tag: string): Position => {
    const diagram = parseHexboard(tag);
    const hexes: Hex[] = [];
    const region: Hex[] = [];
    const red: Hex[] = [];
    const blue: Hex[] = [];
    const up: Hex[] = [];
    const down: Hex[] = [];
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
        if (cell.stone === 'R' && /^[↑↗↖]$/.test(cell.label ?? '')) up.push(h);
        if (cell.stone === 'R' && /^[↓↘↙]$/.test(cell.label ?? '')) down.push(h);
    }
    return {
        hexes,
        region,
        red,
        blue,
        edge: diagram.edges.has('bottom'),
        rows: diagram.rows,
        sides: (['top', 'left', 'right'] as const).filter(side => diagram.edges.has(side)).map(side => ({
            side,
            hexes: [...diagram.cells.values()]
                .filter(({ x, y }) => side === 'top' ? y === 1 : x === (side === 'left' ? 1 : diagram.cols))
                .map(({ x, y }) => fromDiagram(x, y, diagram.rows)),
        })).filter(({ hexes }) => hexes.length),
        labels,
        shades,
        up,
        down,
        terminals: [],
        joined: [],
        ladders: [],
    };
};

/** A cell named as in HexWiki ("b3"). */
export const hexOf = (position: Position, name: string): Hex => fromDiagram(...parseCellName(name), position.rows);

/** A card's position for one of its claims, by index. */
export const positionOf = (card: Card, k = 0): Position => {
    const position = positionFromHexboard(card.hexboard);
    const claim = card.claims[k];
    if (!claim || !('connect' in claim)) return position;
    const at = (name: string) => hexOf(position, name);
    const joined = claim.connect.filter(group => group !== 'edge').map(group => group.map(at));
    const terminals = new Set(joined.flat().map(hexKey));
    const labels = new Map(position.labels);
    if (position.red.length > terminals.size) {
        for (const k of position.red.map(hexKey)) {
            if (terminals.has(k) && !labels.has(k)) labels.set(k, '↑');
            if (!terminals.has(k) && /^[↑↗↖]$/.test(labels.get(k) ?? '')) labels.delete(k);
        }
    }
    return {
        ...position,
        edge: claim.connect.includes('edge'),
        labels,
        terminals: joined.flat(),
        joined,
        ...claim.pivot ? { pivot: at(claim.pivot) } : {},
        ladders: (claim.ladders ?? []).map(({ arrow, cells }) => ({ arrow, cells: cells.map(at) })),
    };
};

/** The cells of L_k for a ladder stone on row k going right, from the stone, a row at a time down, each from the back. */
const ladderPattern = (row: number): Hex[] => {
    const cells: Hex[] = [];
    for (let d = 1; d < row; d++) for (let j = L_K[row].length - 1; j >= 0; j--) if (L_K[row][j] >= row - d) cells.push({ c: d - j, r: -d });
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
        for (const [stone, ahead] of [[a, []], [at(a, { c: -1, r: 0 }), column]] as [Hex, Hex[]][]) {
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
 * Red gets both ladders: a ladder on one side, and on the other a ladder too or one red move away
 * from one (its ladder stone's cell clear, next to a red stone), the two needing different cells.
 * Each alternative of `sides` is the stones, the ladder stone, then the clear cells.
 */
const bothGoals = (region: Region, stones: number[], sides: Goal[]): Goal => {
    const n = stones.length;
    const inHand = (side: Goal) => [...side, ...side.flatMap(alternative => {
        const stone = alternative[n];
        return region.nbrs[stone].filter(q => !alternative.includes(clear(q)))
            .map(q => [...stones, q, clear(stone), ...alternative.slice(n + 1)]);
    })];
    return sides.flatMap((live, k) => inHand(sides[1 - k]).flatMap(other => live
        .filter(alternative => !alternative.slice(n + 1).some(t => other.slice(n + 1).includes(t)))
        .map(alternative => [...alternative, ...other.slice(n)])));
};

/**
 * What Red has to connect, as the solver's goal over a region of the position. A pivot's cell
 * will do instead; in a ladder creation template a ladder will (see `ladderGoals`), or both
 * ladders (see `bothGoals`).
 */
export const goalOf = (position: Position, region: Region): Goal => {
    const terminals = position.terminals.map(h => region.at(h)!);
    if (!position.edge) return [terminals];
    if (position.pivot) return [[...terminals, EDGE], [region.at(position.pivot)!, EDGE]];
    const { ladders } = position;
    if (!ladders.length) return [[...terminals, EDGE]];
    const ladderGoal = ({ cells, arrow }: { cells: Hex[]; arrow: string }) => ladderGoals(position, region, cells, arrow, terminals);
    const goal = [[...terminals, EDGE], ...ladders.length > 1 ? bothGoals(region, terminals, ladders.map(ladderGoal)) : ladderGoal(ladders[0])];
    return [...new Map(goal.map(alternative => [[...alternative].sort((a, b) => a - b).join(), alternative])).values()];
};

/** The region the solver plays in, the stones of each group joined outside the diagram. */
export const regionOf = (position: Position) => new Region(position.region, position.edge, position.joined);

/** The region, its starting state, and the goal: the terminals joined, with the edge if any. */
export const problemOf = (position: Position) => {
    const region = regionOf(position);
    const state = new Uint8Array(region.size);
    for (const h of position.red) if (region.at(h) !== undefined) state[region.at(h)!] = RED;
    for (const h of position.blue) if (region.at(h) !== undefined) state[region.at(h)!] = BLUE;
    return { region, state, goal: goalOf(position, region) };
};

/** A template or a pivot as a library entry for the solver's chain finder. */
export const patternOf = (id: string, position: Position): Pattern => {
    const stones = new Set([...position.red, ...position.blue].map(hexKey));
    const terminals = new Set(position.terminals.map(hexKey));
    return {
        id,
        red: position.terminals,
        helpers: position.red.filter(h => !terminals.has(hexKey(h))),
        carrier: position.region.filter(h => !stones.has(hexKey(h))),
        edge: position.edge,
        ...position.pivot ? { kind: 'pivot', pivot: position.pivot } : { kind: 'template' },
    };
};
