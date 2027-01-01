/*
 * Ladders along red stones (HexWiki's capped flanks), drawn at random. A run's code names its
 * pieces in order, then how it is turned (an index into ALL_SYMMETRIES): "F1 F2 C1 7".
 *
 * Diagram coordinates (x, y), y down. The ladder stone stands two rows above the floor's first
 * stone, (0, 0), and each piece is drawn from the floor's last stone.
 */
import type { Card } from './cards.js';
import { ALL_SYMMETRIES } from './geometry.js';

type Cell = [x: number, y: number];
/** A floor's next stone: touching the last one, or a bridge away. */
const FLOORS: Record<string, { stone: Cell; empty: Cell[] }> = {
    F1: { stone: [1, 0], empty: [[0, -1], [1, -2], [1, -1]] },
    F2: { stone: [2, -1], empty: [[0, -1], [1, -3], [1, -2], [1, -1], [1, 0], [2, -3], [2, -2]] },
};
/** The stone ahead that stops the ladder. */
const CAPS: Record<string, { stone: Cell; empty: Cell[] }> = {
    C1: { stone: [1, -1], empty: [[0, -1], [1, -2]] },
    C2: { stone: [1, -2], empty: [[0, -1], [1, -1]] },
};

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export const randomRun = () => [
    ...Array.from({ length: pick([2, 3]) }, () => pick(Object.keys(FLOORS))),
    pick(Object.keys(CAPS)),
    pick([...ALL_SYMMETRIES.keys()]),
].join(' ');

/** The card with a run as its diagram: Red connects every stone. */
export const withRun = (card: Card, code: string): Card => {
    const pieces = code.split(' ');
    const turn = ALL_SYMMETRIES[Number(pieces.pop())];
    const red: Cell[] = [[0, -2], [0, 0]], empty: Cell[] = [];
    let last: Cell = [0, 0];
    const from = ([x, y]: Cell): Cell => [x + last[0], y + last[1]];
    for (const name of pieces) {
        const piece = FLOORS[name] ?? CAPS[name];
        empty.push(...piece.empty.map(from));
        red.push(from(piece.stone));
        last = from(piece.stone);
    }
    const turned = (cells: Cell[]) => cells.map(([x, y]): Cell => {
        const { c, r } = turn({ c: x + y, r: -y });
        return [c + r, -r];
    });
    const all = turned([...red, ...empty]);
    const [left, top] = [0, 1].map(k => Math.min(...all.map(cell => cell[k])) - 1);
    const names = (cells: Cell[]) => turned(cells).map(([x, y]) => `${String.fromCharCode(96 + x - left)}${y - top}`);
    const [cols, rows] = [0, 1].map(k => Math.max(...all.map(cell => cell[k])) - Math.min(...all.map(cell => cell[k])) + 1);
    return {
        ...card,
        hexboard: `size="${rows}x${cols}" edges="none" visible="${names([...red, ...empty]).join(' ')}" contents="R ${names(red).join(' ')}"`,
        claims: [{ connect: names(red).map(name => [name]) }],
    };
};
