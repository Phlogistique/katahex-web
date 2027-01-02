/* Plain checks of positions, without the solver's rules, for the tests. */
import type { Cut } from './engine.js';
import { BLUE, clear, EDGE, emptyCells, type Goal, RED, type Region, withStone } from './solver.js';

/** Whether some alternative of the goal has its terminals joined by red stones, and none of its clear cells Blue's. */
export const joined = (region: Region, goal: Goal, s: Uint8Array) => goal.some(terminals => {
    if (terminals.some(t => t < EDGE && s[clear(t)] === BLUE)) return false;
    const nodes = terminals.filter(t => t >= EDGE).map(t => t === EDGE ? region.edgeNode : t);
    const red = (i: number) => i === region.edgeNode || s[i] === RED;
    if (!red(nodes[0])) return false;
    const seen = new Set([nodes[0]]);
    const stack = [nodes[0]];
    while (stack.length) {
        for (const j of region.graph[stack.pop()!]) {
            if (red(j) && !seen.has(j)) {
                seen.add(j);
                stack.push(j);
            }
        }
    }
    return nodes.every(i => seen.has(i));
});

/**
 * Whether Blue's cut keeps Red apart: after each of Red's `moves`, then whichever cell of each pair
 * Red takes, every cell the cut does not name being Red's. Red reaches a ladder as soon as its cells
 * are clear, so a goal with clear cells is also checked while pairs are still open.
 */
export const cutHolds = (region: Region, goal: Goal, after: Uint8Array, { moves, pairs }: Cut) => {
    const s = after.slice();
    for (const [k, i] of moves.entries()) {
        s[i] = k % 2 ? RED : BLUE;
        if (k % 2 && joined(region, goal, s)) return false;
    }
    emptyCells(s).filter(i => !pairs.flat().includes(i)).forEach(i => s[i] = RED);
    const choices = goal.flat().some(t => t < EDGE) ? 3 : 2;
    return Array.from({ length: choices ** pairs.length }).every((_, n) => {
        const t = s.slice();
        pairs.forEach(([a, b], k) => {
            const choice = Math.floor(n / choices ** k) % choices;
            if (choice < 2) [t[a], t[b]] = choice ? [RED, BLUE] : [BLUE, RED];
        });
        return [t, ...emptyCells(t).map(i => withStone(t, i, RED))].every(t => !joined(region, goal, t));
    });
};
