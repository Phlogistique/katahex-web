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
 *     it then also wins against the other move alone. The other moves must also stay out of the
 *     cells the graph shows from there on (`support`), and the graph from there on must still win
 *     with them (`beats`), or the graph would show a line that does not hold for them.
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
interface Node { must: number[]; threats: Threat[]; groups: Group[]; chain?: { pattern: string; cells: number[] }[]; as?: string }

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
        // `shadow`: the same moves played without `extra`, where the stored proof looks Red's move up.
        // It differs from t with `extra` emptied once the solver fills cells that `extra` made dead.
        const holds = (t: Uint8Array, shadow: Uint8Array | null, mover: Colour): boolean => {
            const k = key(t) + (shadow ? key(shadow) : '-') + mover;
            if (memo.has(k)) return memo.get(k)!;
            const moves = expand(t, mover);
            let result: boolean;
            if (typeof moves === 'boolean') result = moves;
            else if (mover === BLUE) {
                result = moves.every(m => holds(child(t, m, BLUE), shadow && (shadow[m] === EMPTY ? child(shadow, m, BLUE) : shadow[m] === BLUE ? shadow : null), RED));
            } else {
                const u = t.slice();
                u[extra] = EMPTY;
                const m = (shadow && proof[diff(shadow)]) ?? answer(u);
                result = m !== undefined && t[m] === EMPTY && holds(child(t, m, RED), shadow && shadow[m] === EMPTY ? child(shadow, m, RED) : null, BLUE);
            }
            memo.set(k, result);
            return result;
        };
        const t = s.slice();
        t[extra] = BLUE;
        return holds(steps.filled.call(solver, t), s, RED);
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
            const next = visit(t);
            const used = new Set([...line, ...support(next)]);
            const group = { blue: [best], line, next };
            const blue = [best, ...beaten.get(best)!.filter(o => o !== best && left.has(o) && !used.has(o) && beats(group, s, o))];
            blue.forEach(o => left.delete(o));
            node.groups.push({ ...group, blue });
        }
        return k;
    };
    /** The cells the graph's argument from node k looks at: a group's other moves must avoid them. */
    const supports = new Map<string, Set<number>>();
    const support = (k: string): Set<number> => {
        if (!supports.has(k)) {
            const n = nodes.get(k)!;
            supports.set(k, new Set([
                ...n.must,
                ...n.threats.flatMap(t => t.area),
                ...(n.chain ?? []).flatMap(c => c.cells),
                ...n.groups.flatMap(g => [...g.line, ...support(g.next)]),
            ]));
        }
        return supports.get(k)!;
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

    /** Whether Red wins in s (Blue to move) by the answers the graph shows from node k. */
    const replayed = new Map<string, boolean>();
    const replays = (k: string, s: Uint8Array): boolean => {
        const memo = `${k} ${key(s)}`;
        if (!replayed.has(memo)) {
            const n = nodes.get(k)!;
            const moves = expand(s, BLUE);
            replayed.set(memo, n.as ? replays(n.as, s) : typeof moves === 'boolean' ? moves : moves.every(b => {
                const group = n.groups.find(g => g.blue.includes(b));
                return !!group && beats(group, s, b);
            }));
        }
        return replayed.get(memo)!;
    };
    /** Whether the graph's line and next node for a group win against Blue's move b in s. */
    const beats = (group: Group, s: Uint8Array, b: number) => {
        const line = (t: Uint8Array) => {
            for (const [i, m] of group.line.entries()) {
                const forced = i % 2 && expand(t, BLUE);
                if (forced === true) return true;
                if (t[m] !== EMPTY || (forced && (forced.length !== 1 || forced[0] !== m))) return false;
                t = child(t, m, i % 2 ? BLUE : RED);
            }
            return replays(group.next, t);
        };
        // Blue's other moves of a group: Red does as if Blue had also played its first move.
        const first = group.blue[0];
        const t = child(s, b, BLUE);
        return line(t) || (b !== first && t[first] === EMPTY && line(child(t, first, BLUE)));
    };
    /** The node keys from the root, each after the nodes it leads to. */
    const below = (k: string, seen = new Set<string>(), order: string[] = []): string[] => {
        if (seen.has(k)) return order;
        seen.add(k);
        const n = nodes.get(k)!;
        for (const next of n.as ? [n.as] : n.groups.map(g => g.next)) below(next, seen, order);
        order.push(k);
        return order;
    };
    const cellsOf = (k: string) => Uint8Array.from(k, Number);
    const root = visit(steps.filled.call(solver, start));
    // Blue's moves the graph answers like another move of their group: they stay on the board below.
    const extras = new Map<string, Set<number>>();
    for (const k of below(root).reverse()) {
        for (const g of nodes.get(k)!.groups) {
            const set = extras.get(g.next) ?? new Set();
            [...g.blue.slice(1), ...(extras.get(k) ?? [])].forEach(o => set.add(o));
            extras.set(g.next, set);
        }
    }
    // A node whose fight the graph already shows from another node points there instead. The nodes
    // below a kept node are settled before it, so a replay never sees a node change afterwards.
    const kept: string[] = [];
    replayed.clear();
    for (const k of below(root)) {
        const n = nodes.get(k)!;
        if (!n.groups.length) continue;
        const s = cellsOf(k);
        const extra = s.slice();
        extras.get(k)?.forEach(o => { if (extra[o] === EMPTY) extra[o] = BLUE; });
        const same = kept.find(other => replays(other, s) && replays(other, extra));
        if (same) nodes.set(k, { must: n.must, threats: [], groups: [], as: same });
        else kept.push(k);
    }
    replayed.clear();
    if (!replays(root, cellsOf(root))) throw new Error(`${id}: the graph shown does not win`);
    const shown = new Set(below(root));
    for (const k of nodes.keys()) if (!shown.has(k)) nodes.delete(k);
    return { root, nodes };
};

/** Red's moves shown when every node is unfolded as a tree, as a lazy tree view would. */
const treeSize = (nodes: Map<string, Node>, k: string, memo = new Map<string, number>()): number => {
    const as = nodes.get(k)!.as;
    if (as) return treeSize(nodes, as, memo);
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
        fights: [...nodes.values()].filter(n => n.groups.length).length,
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
