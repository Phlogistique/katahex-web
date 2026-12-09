/*
 * Turns stored validity proofs (data/proofs/, from prove-catalogue.ts) into a graph a person can
 * read, and prints how much smaller it is than the stored proof unfolded as a tree. Run from ui/:
 *   npx esbuild scripts/explain-proofs.ts --bundle --platform=node --outfile=/tmp/explain.cjs && node /tmp/explain.cjs [--write] [id...]
 * With --write, it writes src/templates/data/explained/<id>.json, which the proof page
 * (ProofApp.vue) shows. Without ids, it takes every template but those in proved-offline.json and
 * those whose stored proof has more than MAX_STORED positions, which take minutes each.
 *
 * A node is a position with Blue to move, keyed by its cells (0 empty, 1 Red, 2 Blue). It lists:
 *   - `threats`: a few of Red's threats (a move, and the templates it would complete) whose areas
 *     leave Blue only the cells of `must`. They are why Blue's other moves need no answer.
 *   - `groups`: Blue's moves in `must`, grouped by Red's answer. A group's Blue moves are all beaten
 *     by the strategy the stored proof gives against its first move: replaying that strategy with
 *     the other move's stone added still wins (`covers`). Since an extra empty cell never hurts Red,
 *     it then also wins against the other move alone.
 *   - In a group, `line` is Red's answer, then the moves while Blue has a single sensible move.
 *   - A node with no group is a leaf: `chain`, the templates that connect Red and their cells, or
 *     `threats` that leave Blue no cell.
 * Positions reached in several ways are one node.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { problemById } from '../src/templates/cards.js';
import offline from '../src/templates/data/proved-offline.json';
import { lemmaOf, proofSetupOf } from '../src/templates/engine.js';
import { BLUE, type Colour, EMPTY, RED, Solver } from '../src/templates/solver.js';
import { readProofs } from './proofs.js';

const MAX_STORED = 600;

interface Threat { move: number; area: number[]; patterns: string[] }
interface Group { blue: number[]; line: number[]; next: string }
interface Node { must: number[]; threats: Threat[]; groups: Group[]; chain?: { pattern: string; cells: number[] }[] }

/** The search's own steps, as checkProof walks them. */
interface Steps {
    expand(s: Uint8Array, mover: Colour): boolean | number[];
    child(s: Uint8Array, m: number, mover: Colour): Uint8Array;
    filled(s: Uint8Array): Uint8Array;
}

const explain = (id: string, library: string[], proof: Record<string, number>) => {
    const { region, arrivals: [{ start, goal }] } = proofSetupOf(problemById.get(id)!);
    const solver = new Solver(region, goal, library.map(l => lemmaOf(problemById.get(l)!)!));
    const steps = solver as unknown as Steps;
    const expand = (s: Uint8Array, mover: Colour) => steps.expand.call(solver, s, mover);
    const child = (s: Uint8Array, m: number, mover: Colour) => steps.child.call(solver, s, m, mover);
    const diff = (s: Uint8Array) => [...s.keys()].filter(i => s[i] !== start[i]).map(i => `${i}${s[i] === RED ? 'R' : 'B'}`).join(' ');
    const key = (s: Uint8Array) => s.join('');

    const threatOf = (s: Uint8Array, m: number): Threat | null => {
        const t = s.slice();
        t[m] = RED;
        if (solver.connected(t)) return { move: m, area: [m], patterns: [] };
        const chain = solver.chain(t);
        return chain && { move: m, area: [m, ...chain.carrier], patterns: chain.links.map(l => l.pattern) };
    };
    /** Red's move in a position with Red to move: the stored one, or one that connects at once. */
    const answer = (s: Uint8Array): number => {
        const stored = proof[diff(s)];
        if (stored !== undefined) return stored;
        return [...s.keys()].find(m => s[m] === EMPTY && threatOf(s, m))!;
    };
    /** Whether Red's stored strategy from `s` (Red to move) still wins with Blue also on `extra`. */
    const covers = (s: Uint8Array, extra: number): boolean => {
        if (s[extra] !== EMPTY) return false;
        const memo = new Map<string, boolean>();
        const holds = (t: Uint8Array, mover: Colour): boolean => {
            const k = key(t) + mover;
            if (memo.has(k)) return memo.get(k)!;
            const moves = expand(t, mover);
            let result: boolean;
            if (typeof moves === 'boolean') result = moves;
            else if (mover === BLUE) result = moves.every(m => holds(child(t, m, BLUE), RED));
            else {
                // The stored move, looked up as if `extra` were still empty.
                const u = t.slice();
                u[extra] = EMPTY;
                const m = answer(u);
                result = m !== undefined && t[m] === EMPTY && holds(child(t, m, RED), BLUE);
            }
            memo.set(k, result);
            return result;
        };
        const t = s.slice();
        t[extra] = BLUE;
        return holds(steps.filled.call(solver, t), RED);
    };

    const nodes = new Map<string, Node>();
    const visit = (s: Uint8Array): string => {
        const k = key(s);
        if (nodes.has(k)) return k;
        const node: Node = { must: [], threats: [], groups: [] };
        nodes.set(k, node);
        const moves = expand(s, BLUE);
        if (moves === false) throw new Error(`${id}: the proof loses`);
        const chain = solver.connected(s) ? { links: [] } : solver.chain(s);
        if (chain) {
            node.chain = chain.links.map(l => ({ pattern: l.pattern, cells: l.carrier }));
            return k;
        }
        node.must = moves === true ? [] : moves;
        node.threats = explainMust(s, new Set(node.must));
        if (moves === true) return k;
        // For each Blue move, the Blue moves its strategy also beats.
        const afters = new Map(moves.map(b => [b, child(s, b, BLUE)]));
        const beaten = new Map(moves.map(b => [b, moves.filter(o => o === b || covers(afters.get(b)!, o))]));
        const left = new Set(moves);
        while (left.size) {
            const count = (b: number) => beaten.get(b)!.filter(o => left.has(o)).length;
            const best = [...left].sort((a, b) => count(b) - count(a))[0];
            const blue = [best, ...beaten.get(best)!.filter(o => o !== best && left.has(o))];
            blue.forEach(o => left.delete(o));
            let t = afters.get(best)!;
            const line: number[] = [];
            for (;;) {
                const r = answer(t);
                line.push(r);
                t = child(t, r, RED);
                const next = expand(t, BLUE);
                if (!Array.isArray(next) || next.length !== 1) break;
                line.push(next[0]);
                t = child(t, next[0], BLUE);
            }
            node.groups.push({ blue, line, next: visit(t) });
        }
        return k;
    };
    /** Few threats whose areas leave Blue only `must`: greedily, the one that rules out most cells. */
    const explainMust = (s: Uint8Array, must: Set<number>): Threat[] => {
        const threats = [...s.keys()].filter(m => s[m] === EMPTY).map(m => threatOf(s, m)).filter((t): t is Threat => t !== null);
        let open = new Set([...s.keys()].filter(m => s[m] === EMPTY));
        const chosen: Threat[] = [];
        while ([...open].some(m => !must.has(m))) {
            const cut = (t: Threat) => [...open].filter(m => !t.area.includes(m)).length;
            const best = threats.sort((a, b) => cut(b) - cut(a) || a.area.length - b.area.length)[0];
            if (!best || cut(best) === 0) break;
            chosen.push(best);
            open = new Set(best.area.filter(m => open.has(m)));
        }
        return chosen;
    };

    const root = visit(steps.filled.call(solver, start));
    return { root, nodes };
};

/** Red's moves shown when every node is unfolded as a tree, as a lazy tree view would. */
const treeSize = (nodes: Map<string, Node>, k: string, memo = new Map<string, number>()): number => {
    if (!memo.has(k)) memo.set(k, nodes.get(k)!.groups.reduce((t, g) => t + Math.ceil(g.line.length / 2) + treeSize(nodes, g.next, memo), 0));
    return memo.get(k)!;
};

const proofs = readProofs();
const write = process.argv.includes('--write');
const ids = process.argv.slice(2).filter(a => a !== '--write');
if (write) mkdirSync('src/templates/data/explained', { recursive: true });
for (const [id, record] of Object.entries(proofs)) {
    if (ids.length ? !ids.includes(id) : offline.includes(id) || Object.keys(record.valid).length > MAX_STORED) continue;
    const t0 = Date.now();
    const { root, nodes } = explain(id, record.library, record.valid);
    if (write) writeFileSync(`src/templates/data/explained/${id}.json`, JSON.stringify({ root, nodes: Object.fromEntries(nodes) }));
    const groups = [...nodes.values()].reduce((t, n) => t + n.groups.length, 0);
    const threats = [...nodes.values()].filter(n => n.groups.length).map(n => n.threats.length);
    console.log(JSON.stringify({
        id,
        stored: Object.keys(record.valid).length,
        nodes: nodes.size,
        groups,
        tree: treeSize(nodes, root),
        // Nodes where a single diagram, intrusions labelled by Red's first answer, would do.
        answersPerNode: +([...nodes.values()].filter(n => n.groups.length).reduce((t, n) => t + new Set(n.groups.map(g => g.line[0])).size, 0) / Math.max(1, [...nodes.values()].filter(n => n.groups.length).length)).toFixed(2),
        groupsPerNode: +(groups / Math.max(1, [...nodes.values()].filter(n => n.groups.length).length)).toFixed(2),
        rootGroups: nodes.get(root)!.groups.map(g => g.blue.length),
        maxThreats: Math.max(0, ...threats),
        ms: Date.now() - t0,
    }));
}
