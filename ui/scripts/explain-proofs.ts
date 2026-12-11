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
 *   - `split`: Red's connection goes through a red group in two links, one that wins in `area` and
 *     one that wins in the other cells. Blue's move is in at most one of them, so each link is
 *     explained on its own, as a `part` (an index in `goals`) whose nodes give Blue the other
 *     link's cells (`off`). Red's moves in a link come from a new search.
 *   - `as`: a node whose fight another node of the same part shows: Red answers as there.
 * Positions reached in several ways are one node. The script ends by replaying the graph.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { problemById } from '../src/templates/cards.js';
import offline from '../src/templates/data/proved-offline.json';
import { lemmaOf, proofSetupOf } from '../src/templates/engine.js';
import { BLUE, type Chain, type Colour, EDGE, EMPTY, type Goal, RED, redGroups, Solver } from '../src/templates/solver.js';
import { readProofs } from './proofs.js';

const MAX_STORED = 600;
/** For the searches a split's links and positions no strategy knows need. */
const BIG = 400000;
/** For trying a split: a link that takes longer is not worth showing apart. */
const SPLIT_BUDGET = 3000;
/** For trying Red's answers: an answer whose proof takes longer is not worth showing. */
const CHOICE_BUDGET = 2000;
/** How many of a Blue move's winning answers, the smallest proofs first, Red's choice weighs. */
const CHOICES = 4;

interface Threat { move: number; area: number[]; patterns: string[] }
/** Red's moves by a proof keyed from `base`; `from`: Red's move before it, from that position. */
interface Strategy { base: Uint8Array; proof: Record<string, number>; from?: { state: Uint8Array; move: number } }
interface Group { blue: number[]; line: number[]; next: string }
interface Node {
    must: number[];
    threats: Threat[];
    groups: Group[];
    chain?: { pattern: string; cells: number[] }[];
    as?: string;
    /** The goal this node proves, an index in `goals`; absent for the template's own goal. */
    part?: number;
    /** Cells given to Blue because they belong to the other link of a split above. */
    off?: number[];
    split?: { area: number[]; parts: string[] };
}

const explain = (id: string, library: string[], stored: Record<string, number>) => {
    const { region, arrivals: [{ start, goal }] } = proofSetupOf(problemById.get(id)!);
    const patterns = library.map(l => lemmaOf(problemById.get(l)!)!);
    const key = (s: Uint8Array) => s.join('');
    const diff = (base: Uint8Array, s: Uint8Array) => [...s.keys()].filter(i => s[i] !== base[i]).map(i => `${i}${s[i] === RED ? 'R' : 'B'}`).join(' ');

    /** A goal the graph proves: the template's own (0), or a link of a split. */
    interface Part {
        goal: Goal;
        solver: Solver;
        expand(s: Uint8Array, mover: Colour): boolean | number[];
        child(s: Uint8Array, m: number, mover: Colour): Uint8Array;
        filled(s: Uint8Array): Uint8Array;
        /** Red's strategies, the most recent first. */
        proofs: Strategy[];
    }
    const parts: Part[] = [];
    const partOf = (g: Goal): number => {
        const found = parts.findIndex(p => JSON.stringify(p.goal) === JSON.stringify(g));
        if (found >= 0) return found;
        const solver = new Solver(region, g, patterns);
        parts.push({
            goal: g,
            solver,
            expand: (s, mover) => solver.evaluate(s, mover),
            child: (s, m, mover) => solver.child(s, m, mover),
            filled: s => solver.filled(s),
            proofs: [],
        });
        return parts.length - 1;
    };
    partOf(goal);
    parts[0].proofs.push({ base: start, proof: stored });
    const nodeKey = (p: number, s: Uint8Array) => p ? `${p}:${key(s)}` : key(s);
    const cellsOf = (k: string) => Uint8Array.from(k.slice(k.indexOf(':') + 1), Number);

    /** Red's threat to play m and connect, in the cells `within` if given, and avoiding `avoid`. */
    const threatOf = (p: number, s: Uint8Array, m: number, within?: number[], avoid?: number): Threat | null => {
        const { solver } = parts[p];
        const t = within ? s.map((c, i) => c === EMPTY && !within.includes(i) ? BLUE : c) : s.slice();
        t[m] = RED;
        if (avoid !== undefined) t[avoid] = BLUE;
        const chain = solver.connection(t);
        return chain && { move: m, area: [m, ...chain.carrier], patterns: chain.links.map(l => l.pattern) };
    };
    /** Red's move in s (Red to move) by a strategy. */
    const moveOf = ({ base, proof, from }: Strategy, s: Uint8Array) => from && key(from.state) === key(s) ? from.move : proof[diff(base, s)];
    /** Red's move in s by `first`, or else by a known strategy, if one covers s. */
    const lookup = (p: number, s: Uint8Array, first?: Strategy): number | undefined => {
        for (const strategy of first ? [first, ...parts[p].proofs] : parts[p].proofs) {
            const m = moveOf(strategy, s);
            if (m !== undefined && s[m] === EMPTY) return m;
        }
        return undefined;
    };
    /**
     * Red's winning answers in s (Red to move) that a short search finds, each with its strategy
     * and its size: Red's moves in its proof.
     */
    const answers = (p: number, s: Uint8Array): { strategy: Strategy; size: number }[] => {
        const { solver, child } = parts[p];
        const found = [];
        for (let m = 0; m < s.length; m++) {
            if (s[m] !== EMPTY) continue;
            const t = child(s, m, RED);
            if (solver.tryRedWins(t, BLUE, CHOICE_BUDGET) !== true) continue;
            const proof = solver.proofOf(t, BLUE);
            found.push({ strategy: { base: t, proof, from: { state: s, move: m } }, size: Object.keys(proof).length });
        }
        return found.sort((a, b) => a.size - b.size).slice(0, CHOICES);
    };
    /** Red's move in s: a known one, one that connects at once, or else a new search's. */
    const answer = (p: number, s: Uint8Array): number => {
        const known = lookup(p, s) ?? [...s.keys()].find(m => s[m] === EMPTY && threatOf(p, s, m));
        if (known !== undefined) return known;
        const { solver } = parts[p];
        if (solver.tryRedWins(s, RED, BIG) !== true) throw new Error(`${id}: no win found`);
        parts[p].proofs.unshift({ base: s, proof: solver.proofOf(s, RED) });
        return lookup(p, s)!;
    };
    /** Whether Red's strategy from `s` (Red to move) still wins with Blue also on `extra`. */
    const covers = (p: number, s: Uint8Array, extra: number, first?: Strategy): boolean => {
        if (s[extra] !== EMPTY) return false;
        const { expand, child, filled } = parts[p];
        const memo = new Map<string, boolean>();
        // `shadow`: the same moves played without `extra`, where the strategy looks Red's move up.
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
                const m = (shadow && lookup(p, shadow, first)) ?? lookup(p, u, first);
                result = m !== undefined && t[m] === EMPTY && holds(child(t, m, RED), shadow && shadow[m] === EMPTY ? child(shadow, m, RED) : null, BLUE);
            }
            memo.set(k, result);
            return result;
        };
        const t = s.slice();
        t[extra] = BLUE;
        return holds(filled(t), s, RED);
    };

    /** Ways to cut part p's goal at a red group x that is not one of its ends: [link, rest]. */
    const cuts = (p: number, s: Uint8Array): [Goal, Goal][] => {
        const g = parts[p].goal;
        const group = redGroups(region, s);
        const node = (t: number) => t === EDGE ? region.edgeNode : t;
        const ends = new Set(g.flat().filter(t => t >= EDGE).map(t => group[node(t)]));
        const middles = new Map<number, number>();
        s.forEach((c, i) => c === RED && !ends.has(group[i]) && !middles.has(group[i]) && middles.set(group[i], i));
        const result: [Goal, Goal][] = [];
        for (const x of middles.values()) {
            if (g.length > 1 && g.every(alt => alt.includes(EDGE))) result.push([[[x, EDGE]], g.map(alt => alt.map(t => t === EDGE ? x : t))]);
            g.forEach(([first, ...rest], j) => {
                if (first === EDGE) return;
                const others = g.filter((_, k) => k !== j);
                result.push([[[first, x]], [[x, ...rest], ...others]]);
                result.push([[[x, ...rest]], [[first, x], ...others]]);
            });
        }
        return result;
    };
    const wins = (p: number, s: Uint8Array) => parts[p].solver.tryRedWins(s, BLUE, SPLIT_BUDGET) === true;
    /** The cells a search's proof of part p from s plays or leans on. */
    const carrierOf = (p: number, s: Uint8Array): Set<number> => {
        const { solver, expand, child } = parts[p];
        const proof = solver.proofOf(s, BLUE);
        const cells = new Set<number>();
        const seen = new Set<string>();
        const walk = (t: Uint8Array, mover: Colour) => {
            if (seen.has(key(t) + mover)) return;
            seen.add(key(t) + mover);
            const chain = solver.connection(t);
            if (chain) return chain.carrier.forEach(i => cells.add(i));
            const moves = expand(t, mover);
            const m = mover === RED ? proof[diff(s, t)] : undefined;
            if (mover === BLUE || m === undefined) {
                // Red's threats, which keep Blue's moves to the mustplay.
                t.forEach((c, i) => { if (c === EMPTY) threatOf(p, t, i)?.area.forEach(j => cells.add(j)); });
            }
            if (mover === BLUE && Array.isArray(moves)) moves.forEach(b => { cells.add(b); walk(child(t, b, BLUE), RED); });
            if (m !== undefined) { cells.add(m); walk(child(t, m, RED), BLUE); }
        };
        walk(s, BLUE);
        return cells;
    };
    /** A cut of part p at s whose link wins in a small area and whose rest wins outside it. */
    const splitOf = (p: number, s: Uint8Array) => {
        let best: { one: number; other: number; area: number[] } | null = null;
        for (const [one, other] of cuts(p, s)) {
            const [a, b] = [partOf(one), partOf(other)];
            if (!wins(a, s)) continue;
            const carrier = carrierOf(a, s);
            const area = [...s.keys()].filter(i => s[i] === EMPTY && carrier.has(i));
            const inside = s.map((c, i) => c === EMPTY && !carrier.has(i) ? BLUE : c);
            const outside = s.map((c, i) => c === EMPTY && carrier.has(i) ? BLUE : c);
            if (wins(a, inside) && wins(b, outside) && (!best || area.length < best.area.length)) best = { one: a, other: b, area };
        }
        return best;
    };

    const nodes = new Map<string, Node>();
    const visit = (p: number, s: Uint8Array, off: number[]): string => {
        const k = nodeKey(p, s);
        if (nodes.has(k)) return k;
        const { solver, expand, child, filled } = parts[p];
        const node: Node = { must: [], threats: [], groups: [], ...p ? { part: p } : {}, ...off.length ? { off } : {} };
        nodes.set(k, node);
        const moves = expand(s, BLUE);
        if (moves === false) throw new Error(`${id}: the proof loses`);
        const chain = solver.connected(s) ? { links: [] as Chain['links'] } : solver.chain(s);
        if (chain) {
            // An OR link shows as the few threats it stands for, if they leave Blue no cell. Its own
            // threats connect Red only when it is the chain's single link.
            const threats = chain.links.some(l => l.pattern === 'or') && explainMust(p, s, new Set(), chain.links.length === 1 ? chain.links[0].threats : []);
            if (threats) node.threats = threats;
            else node.chain = chain.links.map(l => ({ pattern: l.pattern, cells: l.carrier }));
            return k;
        }
        const split = moves === true ? null : splitOf(p, s);
        if (split) {
            const area = new Set(split.area);
            const halves = [
                { q: split.one, t: s.map((c, i) => c === EMPTY && !area.has(i) ? BLUE : c) },
                { q: split.other, t: s.map((c, i) => c === EMPTY && area.has(i) ? BLUE : c) },
            ];
            node.split = { area: split.area, parts: halves.map(({ q, t }) => {
                const u = parts[q].filled(t);
                if (parts[q].solver.tryRedWins(u, BLUE, BIG) !== true) throw new Error(`${id}: a link does not win`);
                parts[q].proofs.push({ base: u, proof: parts[q].solver.proofOf(u, BLUE) });
                return visit(q, u, [...new Set([...off, ...[...u.keys()].filter(i => u[i] === BLUE && s[i] === EMPTY)])]);
            }) };
            return k;
        }
        const threats = explainMust(p, s, new Set(moves === true ? [] : moves));
        if (!threats) throw new Error(`${id}: the threats leave Blue more than the mustplay`);
        node.threats = threats;
        if (moves === true) return k;
        // Red answers Blue's other moves by a threat that avoids them.
        const must = node.must = moves.filter(b => threats.every(t => t.area.includes(b)));
        const known = (strategy: Strategy, b: number) => {
            const t = child(s, b, BLUE);
            return expand(t, RED) === true || moveOf(strategy, t) !== undefined;
        };
        if (!parts[p].proofs.some(strategy => must.every(b => known(strategy, b)))) {
            // No strategy knows this position (the stored proof stops at a split's link): search one.
            if (solver.tryRedWins(s, BLUE, BIG) !== true) throw new Error(`${id}: no win found`);
            parts[p].proofs.push({ base: s, proof: solver.proofOf(s, BLUE) });
        }
        // Red's answer: for a Blue move b, among a few that win, the one whose proof is the
        // smallest for each Blue move its strategy beats, b's included.
        const afters = new Map(must.map(b => [b, child(s, b, BLUE)]));
        const options = new Map(must.map(b => [b, answers(p, afters.get(b)!)]));
        const left = new Set(must);
        while (left.size) {
            let pick: { best: number; strategy?: Strategy; beaten: number[]; score: number } | null = null;
            for (const b of left) {
                for (const { strategy, size } of [...options.get(b)!, { strategy: undefined, size: Infinity }]) {
                    const beaten = [...left].filter(o => o === b || covers(p, afters.get(b)!, o, strategy));
                    const score = (size + 1) / beaten.length;
                    if (!pick || score < pick.score) pick = { best: b, strategy, beaten, score };
                }
            }
            const { best, strategy, beaten } = pick!;
            if (strategy) parts[p].proofs.unshift(strategy);
            let t = afters.get(best)!;
            const line: number[] = [];
            for (;;) {
                const r = answer(p, t);
                line.push(r);
                t = child(t, r, RED);
                const next = expand(t, BLUE);
                if (!Array.isArray(next) || next.length !== 1) break;
                line.push(next[0]);
                t = child(t, next[0], BLUE);
            }
            const next = visit(p, t, off);
            const used = new Set([...line, ...support(next)]);
            const group = { blue: [best], line, next };
            const blue = [best, ...beaten.filter(o => o !== best && !used.has(o) && beats(p, group, s, o))];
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
                ...n.split ? [...n.split.area, ...n.split.parts.flatMap(q => [...support(q)])] : [],
            ]));
        }
        return supports.get(k)!;
    };
    /**
     * Few threats whose areas leave Blue at most `must`, and as few of its cells as they can:
     * greedily, the one that rules out most cells; null if they cannot. The candidates are Red's
     * threat on each cell, the same move's threats that avoid a cell of it, and `extra`, an OR
     * link's threats.
     */
    const explainMust = (p: number, s: Uint8Array, must: Set<number>, extra: number[][] = []): Threat[] | null => {
        const first = [...s.keys()].filter(m => s[m] === EMPTY).map(m => threatOf(p, s, m)).filter((t): t is Threat => t !== null);
        const threats = [
            ...first,
            ...first.flatMap(t => t.area.slice(1).map(c => threatOf(p, s, t.move, undefined, c))),
            ...extra.map(([m, ...cells]) => threatOf(p, s, m, cells)),
        ].filter((t): t is Threat => t !== null);
        let open = new Set([...s.keys()].filter(m => s[m] === EMPTY));
        const chosen: Threat[] = [];
        for (;;) {
            const cut = (t: Threat) => [...open].filter(m => !t.area.includes(m)).length;
            const best = threats.sort((a, b) => cut(b) - cut(a) || a.area.length - b.area.length)[0];
            if (!best || cut(best) === 0) break;
            chosen.push(best);
            open = new Set(best.area.filter(m => open.has(m)));
        }
        return [...open].every(m => must.has(m)) ? chosen : null;
    };

    /**
     * Whether Red wins in s (Blue to move) by the answers the graph shows from node k. At a split,
     * Blue's move is in at most one link's cells, so each link is replayed with the other's cells Blue's.
     */
    const replayed = new Map<string, boolean>();
    const replays = (k: string, s: Uint8Array): boolean => {
        const memo = `${k} ${key(s)}`;
        if (!replayed.has(memo)) {
            const n = nodes.get(k)!;
            const { expand } = parts[n.part ?? 0];
            let result: boolean;
            if (n.as) result = replays(n.as, s);
            else if (n.split) {
                const area = new Set(n.split.area);
                result = n.split.parts.every((q, j) => {
                    const t = s.map((c, i) => c === EMPTY && area.has(i) === !!j ? BLUE : c);
                    return replays(q, parts[nodes.get(q)!.part ?? 0].filled(t));
                });
            } else {
                const moves = expand(s, BLUE);
                result = typeof moves === 'boolean' ? moves : moves.every(b => {
                    const group = n.groups.find(g => g.blue.includes(b));
                    return group ? beats(n.part ?? 0, group, s, b) : n.threats.some(t => threatWins(n.part ?? 0, s, b, t));
                });
            }
            replayed.set(memo, result);
        }
        return replayed.get(memo)!;
    };
    /** Whether Red's threat t wins against Blue's move b in s, b being outside its area. */
    const threatWins = (p: number, s: Uint8Array, b: number, t: Threat) => {
        const { expand, child } = parts[p];
        const u = child(s, b, BLUE);
        return !t.area.includes(b) && (expand(u, RED) === true || (u[t.move] === EMPTY && expand(child(u, t.move, RED), BLUE) === true));
    };
    /** Whether the graph's line and next node for a group win against Blue's move b in s. */
    const beats = (p: number, group: Group, s: Uint8Array, b: number) => {
        const { expand, child } = parts[p];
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
    const nextsOf = (n: Node) => n.as ? [n.as] : n.split ? n.split.parts : n.groups.map(g => g.next);
    const below = (k: string, seen = new Set<string>(), order: string[] = []): string[] => {
        if (seen.has(k)) return order;
        seen.add(k);
        for (const next of nextsOf(nodes.get(k)!)) below(next, seen, order);
        order.push(k);
        return order;
    };
    const root = visit(0, parts[0].filled(start), []);
    // Blue's moves the graph answers like another move of their group: they stay on the board below.
    const extras = new Map<string, Set<number>>();
    for (const k of below(root).reverse()) {
        const n = nodes.get(k)!;
        const inherited = [...extras.get(k) ?? []];
        for (const g of n.groups) {
            const set = extras.get(g.next) ?? new Set();
            [...g.blue.slice(1), ...inherited].forEach(o => set.add(o));
            extras.set(g.next, set);
        }
        for (const q of n.split?.parts ?? []) extras.set(q, new Set([...extras.get(q) ?? [], ...inherited]));
    }
    // A node whose fight the graph already shows from another node of the same part points there
    // instead. The nodes below a kept node are settled before it, so a replay never sees a node
    // change afterwards.
    const kept: string[] = [];
    replayed.clear();
    for (const k of below(root)) {
        const n = nodes.get(k)!;
        if (!n.groups.length && !n.split) continue;
        const s = cellsOf(k);
        const extra = s.slice();
        extras.get(k)?.forEach(o => { if (extra[o] === EMPTY) extra[o] = BLUE; });
        const same = kept.find(other => nodes.get(other)!.part === n.part && replays(other, s) && replays(other, extra));
        if (same) nodes.set(k, { must: n.must, threats: [], groups: [], as: same, ...n.part ? { part: n.part } : {}, ...n.off ? { off: n.off } : {} });
        else kept.push(k);
    }
    replayed.clear();
    if (!replays(root, cellsOf(root))) throw new Error(`${id}: the graph shown does not win`);
    const shown = new Set(below(root));
    for (const k of nodes.keys()) if (!shown.has(k)) nodes.delete(k);
    return { root, nodes, goals: parts.map(p => p.goal) };
};

/** Red's moves shown when every node is unfolded as a tree, as a lazy tree view would. */
const treeSize = (nodes: Map<string, Node>, k: string, memo = new Map<string, number>()): number => {
    const { as, split } = nodes.get(k)!;
    if (as) return treeSize(nodes, as, memo);
    if (split) return split.parts.reduce((t, q) => t + treeSize(nodes, q, memo), 0);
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
    const { root, nodes, goals } = explain(id, record.library, record.valid);
    if (write) writeFileSync(`src/templates/data/explained/${id}.json`, JSON.stringify({ root, goals, nodes: Object.fromEntries(nodes) }));
    const groups = [...nodes.values()].reduce((t, n) => t + n.groups.length, 0);
    const threats = [...nodes.values()].filter(n => n.groups.length).map(n => n.threats.length);
    console.log(JSON.stringify({
        id,
        stored: Object.keys(record.valid).length,
        nodes: nodes.size,
        fights: [...nodes.values()].filter(n => n.groups.length).length,
        splits: [...nodes.values()].filter(n => n.split).length,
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
