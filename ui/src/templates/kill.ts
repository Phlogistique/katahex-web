/*
 * Killing Blue's stones in cells Red has captured: when Blue plays there, Red answers so that
 * Blue's stone can no longer help Blue. For some cells, Red's answers also need the claim's
 * `space`, as when Red answers a vulnerable cell of a bridge at the other one: Red must then
 * hold them whatever Blue plays in that space too.
 *
 * A chain of blue stones there is dead if any two of its neighbours that are not red already
 * touch, directly or through another blue group: the chain then connects nothing new. Cells
 * around the diagram that it does not show count as empty, and edges as stones: left and right
 * blue, top and bottom red.
 *
 * The search runs in scripts/prove-kills.ts, which stores its proofs; the trainer only reads them.
 */
import type { Card } from './cards.js';
import type { Setup } from './engine.js';
import { fromDiagram, NEIGHBOURS } from './geometry.js';
import { parseHexboard } from './hexboard.js';
import { BLUE, EMPTY, RED, withStone } from './solver.js';
import { hexOf } from './template.js';

type Node = string;

/** Cells of a cells card's claim: those it asks for, or its `space`. */
export const targetsOf = (card: Card, { position, region }: Setup, part: 'find' | 'space' = 'find'): number[] => {
    const [claim] = card.claims;
    return claim && 'find' in claim ? (claim[part] ?? []).map(name => region.at(hexOf(position, name))!) : [];
};

/** A cells card's answer: the empty cells of its claim. */
export const cellsOf = (card: Card, s: Setup) => targetsOf(card, s).filter(i => s.start[i] === EMPTY);

export const killerOf = (card: Card, setup: Setup) => {
    const targets = targetsOf(card, setup);
    /** Where Blue plays and Red answers. */
    const played = [...targets, ...targetsOf(card, setup, 'space')];
    const diagram = parseHexboard(card.hexboard);
    const { region } = setup;
    const indexOf = (x: number, y: number) => region.at(fromDiagram(x, y, diagram.rows));
    /** The diagram's edge at a cell outside it, or else the cell. */
    const nodeAt = (x: number, y: number): Node => [
        x < 1 && 'left' as const, x > diagram.cols && 'right' as const, y < 1 && 'top' as const, y > diagram.rows && 'bottom' as const,
    ].find(side => side && diagram.edges.has(side)) || `${x},${y}`;
    const neighbours = (node: Node): Node[] => {
        if (!/,/.test(node)) return [];
        const [x, y] = node.split(',').map(Number);
        return NEIGHBOURS.map(([dx, dy]) => nodeAt(x + dx, y + dy));
    };
    const touch = (a: Node, b: Node) => neighbours(a).includes(b) || neighbours(b).includes(a);
    const colourOf = (state: Uint8Array, node: Node) => {
        if (node === 'left' || node === 'right') return BLUE;
        if (node === 'top' || node === 'bottom') return RED;
        const [x, y] = node.split(',').map(Number);
        const i = indexOf(x, y);
        if (i !== undefined) return state[i];
        const stone = diagram.cells.get(node)?.stone;
        return stone === 'R' ? RED : stone === 'B' ? BLUE : EMPTY;
    };
    const nodeOf = (i: number) => {
        const { c, r } = region.hexes[i];
        const y = diagram.rows - r + 1;
        return `${c - y},${y}`;
    };
    const nameOf = (i: number) => {
        const [x, y] = nodeOf(i).split(',').map(Number);
        return `${String.fromCharCode(96 + x)}${y}`;
    };
    const cellOf = (name: string) => indexOf(name.charCodeAt(0) - 96, Number(name.slice(1)))!;

    /** The blue group of a node, outside `chain`; only as far as the cells next to the region. */
    const groupOf = (state: Uint8Array, start: Node, chain: Set<Node>) => {
        const group = new Set([start]);
        for (const node of group) {
            for (const next of neighbours(node)) {
                if (!chain.has(next) && !group.has(next) && colourOf(state, next) === BLUE) group.add(next);
            }
        }
        return group;
    };
    const dead = (state: Uint8Array, chain: Set<Node>) => {
        const live = [...new Set([...chain].flatMap(neighbours))].filter(n => !chain.has(n) && colourOf(state, n) !== RED);
        const reach = live.map(n => colourOf(state, n) === BLUE ? groupOf(state, n, chain) : new Set([n]));
        const groups = reach.filter((_, i) => colourOf(state, live[i]) === BLUE);
        const near = (set: Set<Node>, n: Node) => set.has(n) || [...set].some(m => touch(m, n));
        return live.every((a, i) => live.every((b, j) => i >= j
            || [...reach[i]].some(m => near(reach[j], m))
            || groups.some(g => near(g, a) && near(g, b))));
    };
    const targetNodes = new Set(targets.map(nodeOf));
    /** Each chain of blue stones in the targets is dead. */
    const allDead = (state: Uint8Array) => targets.every(i => {
        if (state[i] !== BLUE) return true;
        const chain = new Set([nodeOf(i)]);
        for (const node of chain) {
            for (const next of neighbours(node)) if (targetNodes.has(next) && colourOf(state, next) === BLUE) chain.add(next);
        }
        return dead(state, chain);
    });
    /** Whether no stone in the targets can matter, whatever is played there. */
    const isDead = () => allDead(targets.reduce((state, i) => withStone(state, i, BLUE), setup.start));
    const full = (state: Uint8Array) => played.every(i => state[i] !== EMPTY);
    const memo = new Map<string, boolean>();
    /** Blue to move: Red ends with every blue stone in the targets dead. */
    const holds = (state: Uint8Array): boolean => {
        if (full(state)) return allDead(state);
        const k = state.join('');
        if (!memo.has(k)) memo.set(k, played.every(i => state[i] !== EMPTY || answersOf(withStone(state, i, BLUE)).length > 0));
        return memo.get(k)!;
    };
    /** Red's answers, null for none. */
    const answersOf = (after: Uint8Array) => [null, ...played].filter(red =>
        red === null ? holds(after) : after[red] === EMPTY && holds(withStone(after, red, RED)));

    /** A position as the stones played since the start, such as "b1B c1R". */
    const keyOf = (state: Uint8Array) => [...state.keys()].filter(i => state[i] !== setup.start[i])
        .map(i => `${nameOf(i)}${state[i] === RED ? 'R' : 'B'}`).join(' ');
    const stateOf = (key: string) => {
        const state = setup.start.slice();
        for (const move of key.split(' ').filter(Boolean)) state[cellOf(move.slice(0, -1))] = move.endsWith('R') ? RED : BLUE;
        return state;
    };
    const play = (after: Uint8Array, red: string) => red === '-' ? after : withStone(after, cellOf(red), RED);

    /** Red's answers in every position they lead to when Blue plays in `cells`, or null if Blue gets through. */
    const proof = (cells = played): Proof | null => {
        if (!holds(setup.start)) return null;
        const result: Proof = {};
        const queue = [setup.start];
        for (const state of queue) {
            const key = keyOf(state);
            if (full(state) || key in result) continue;
            result[key] = {};
            for (const blue of cells.filter(i => state[i] === EMPTY)) {
                const after = withStone(state, blue, BLUE);
                const answers = answersOf(after).map(red => red === null ? '-' : nameOf(red));
                result[key][nameOf(blue)] = answers;
                queue.push(...answers.map(red => play(after, red)));
            }
        }
        return result;
    };
    /** Checks a proof position by position, without search. */
    const check = (p: Proof) => '' in p && Object.entries(p).every(([key, answers]) => {
        const state = stateOf(key);
        return played.every(blue => {
            if (state[blue] !== EMPTY) return true;
            const after = withStone(state, blue, BLUE);
            const list = answers[nameOf(blue)] ?? [];
            return list.length > 0 && list.every(red => {
                const i = red === '-' ? null : cellOf(red);
                if (i !== null && !(played.includes(i) && after[i] === EMPTY)) return false;
                const next = play(after, red);
                return full(next) ? allDead(next) : keyOf(next) in p;
            });
        });
    });
    return { proof, check, isDead, keyOf, cellOf, nameOf };
};

/**
 * Red's answers, by position (`keyOf`), then by Blue's move: every answer after which Red still
 * kills, '-' if Red need not answer. Cells by name, such as "b1".
 */
export type Proof = Record<string, Record<string, string[]>>;
