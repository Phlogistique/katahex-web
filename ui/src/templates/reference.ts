/* Plain checks of positions, without the solver's rules, for the tests. */
import type { Cut } from './engine.js';
import { BLUE, EDGE, EMPTY, type Goal, RED, type Region } from './solver.js';

/** Whether some alternative of the goal has its terminals joined by red stones. */
export const joined = (region: Region, goal: Goal, s: Uint8Array) => goal.some(terminals => {
    const nodes = terminals.map(t => t === EDGE ? region.edgeNode : t);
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

/** Whether Blue's cut keeps Red apart whichever cell of each pair Red takes, every cell it does not name being Red's. */
export const cutHolds = (region: Region, goal: Goal, after: Uint8Array, { moves, pairs }: Cut) =>
    Array.from({ length: 2 ** pairs.length }).every((_, choice) => {
        const s = after.map(c => c === EMPTY ? RED : c);
        moves.forEach((i, k) => s[i] = k % 2 ? RED : BLUE);
        pairs.forEach((pair, k) => s[pair[choice >> k & 1]] = BLUE);
        return !joined(region, goal, s);
    });
