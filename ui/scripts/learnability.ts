/*
 * The learnability measure (src/templates/notes/quality-campaign/learnability.md): for each
 * defence position of each template, pivot and ladder escape card, which first intrusions a naive
 * player who knows the cards taught before cannot answer, and how many answers it must memorise.
 * Appends one JSON line per position to the output file.
 *   npm run script learnability -- [--shard=i/n] [--depth=3] [--work=N] [--tree=50] [--out=file] [--cache=file] [ids...]
 * learnability.py, next to the note, turns the lines into learnability-cards.txt.
 *
 * The cache file keeps every position measured, keyed by the patterns of the cards known before:
 * after a reorder, only the positions whose known patterns changed are measured again.
 *
 * `--work` bounds each phase (answer groups, depth, then `--tree` times more for the answer
 * hierarchy) of each position, counted in positions the full solver searches plus positions where a
 * solver looks for a chain, so that the result does not depend on the machine's load.
 */
import { createHash } from 'crypto';
import { appendFileSync, existsSync, readFileSync } from 'fs';
import { type Card, CARDS } from '../src/templates/cards.js';
import { CardEngine, lemmaOf } from '../src/templates/engine.js';
import { escapeOf } from '../src/templates/ladders.js';
import { BLUE, EMPTY, type Pattern, RED, Solver } from '../src/templates/solver.js';

const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => args.find(a => a.startsWith(`--${name}=`))?.split('=')[1] ?? dflt;
const [shard, shards] = opt('shard', '0/1').split('/').map(Number);
const MAX_DEPTH = Number(opt('depth', '3'));
const WORK = Number(opt('work', '20000'));
const TREE = Number(opt('tree', '50'));
const OUT = opt('out', 'learnability.jsonl');
const CACHE = opt('cache', 'learnability-cache.jsonl');
const BUDGET = 20000;
const QUICK = 1000;
const ids = args.filter(a => !a.startsWith('--'));

class OutOfWork extends Error {}

const hash = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 12);

const analyse = (card: Card, arrival: number, known: Card[], out: any) => {
    const engine = new CardEngine(card, known.map(c => c.id), { arrival });
    const { full } = engine;
    const { region, goal, start } = engine.setup;
    const patterns = known.map(lemmaOf).filter((p): p is Pattern => p !== null);
    const naiveSolvers = { and: new Solver(region, goal, patterns, false), or: new Solver(region, goal, patterns, true) };
    const filled = (s: Uint8Array) => { const t = s.slice(); full.fillDead(t); return t; };
    const child = (s: Uint8Array, m: number, c: number) => { const t = s.slice(); t[m] = c; full.fillDead(t); return t; };
    const empties = (s: Uint8Array) => [...s.keys()].filter(i => s[i] === EMPTY);
    let limit = Infinity, chains = 0;
    /** Positions the full solver searched, plus positions where a solver looked for a chain. */
    const work = () => full.nodes + chains;
    const tick = () => { if (work() > limit) throw new OutOfWork(); };
    const isStatic = (solver: Solver, s: Uint8Array) => { chains++; return solver.connected(s) || solver.chain(s) !== null; };
    const linksAfter = (solver: Solver, t: Uint8Array, m: number) => { chains++; const u = t.slice(); u[m] = RED; return solver.connected(u) ? 0 : solver.chain(u)?.links.length ?? -1; };
    const naiveAll = (solver: Solver, t: Uint8Array) => empties(t).filter(m => linksAfter(solver, t, m) >= 0);
    const naiveAny = (solver: Solver, t: Uint8Array) => empties(t).some(m => linksAfter(solver, t, m) >= 0);

    /** One winning answer, by a full search (Red to move). */
    const answerMemo = new Map<string, number | null>();
    const answerOf = (t: Uint8Array): number | null => {
        const k = t.join('');
        if (answerMemo.has(k)) return answerMemo.get(k)!;
        tick();
        let a: number | null = empties(t).find(m => linksAfter(full, t, m) >= 0) ?? null;
        if (a === null && full.tryRedWins(t, RED, BUDGET) === true) a = full.proofOf(t, RED)[''] ?? null;
        answerMemo.set(k, a);
        return a;
    };
    /** Winning answers a short search proves, among Red's mustplay. */
    const quickWins = (t: Uint8Array): number[] => {
        const ex = full.evaluate(t.slice(), RED);
        if (ex === true) return empties(t).filter(m => linksAfter(full, t, m) >= 0);
        const w: number[] = [];
        if (Array.isArray(ex)) for (const m of ex) { tick(); if (full.tryRedWins(child(t, m, RED), BLUE, QUICK) === true) w.push(m); }
        return w;
    };
    /** The fewest answers that beat every hard intrusion: greedy, then exact branch and bound. */
    const minCover = (hard: { b: number; W: number[] }[]) => {
        const left = new Set(hard.map(h => h.b));
        const chosen: number[] = [];
        while (left.size) {
            const count = new Map<number, number>();
            for (const h of hard) if (left.has(h.b)) for (const r of h.W) count.set(r, (count.get(r) ?? 0) + 1);
            if (!count.size) break;
            const [r] = [...count].sort((a, b) => b[1] - a[1])[0];
            chosen.push(r);
            for (const h of hard) if (h.W.includes(r)) left.delete(h.b);
        }
        let best = chosen.length, bestSet = chosen;
        if (!left.size && hard.length <= 40) {
            const rec = (rest: { b: number; W: number[] }[], picked: number[]) => {
                if (!rest.length) { if (picked.length < best) { best = picked.length; bestSet = picked; } return; }
                if (picked.length + 1 >= best) return;
                const h = rest.reduce((a, b) => a.W.length <= b.W.length ? a : b);
                for (const r of h.W) rec(rest.filter(x => !x.W.includes(r)), [...picked, r]);
            };
            rec(hard, []);
        }
        return { size: bestSet.length, set: bestSet };
    };

    type Res = { depth: number; rules: number; truncated: boolean };
    const memo = new Map<string, Res>();
    /** A position with Blue to move, below the root: the strategy plays the full solver's answer. */
    const node = (mode: 'and' | 'or', s: Uint8Array, depth: number): Res => {
        const naive = naiveSolvers[mode];
        const mk = `${mode}${s.join('')}`;
        if (memo.has(mk)) return memo.get(mk)!;
        let res: Res = { depth: 0, rules: 0, truncated: false };
        if (!isStatic(naive, s)) {
            const live = filled(s);
            const hard: { t: Uint8Array; a: number | null }[] = [];
            for (const b of empties(s).filter(i => live[i] === EMPTY)) {
                tick();
                const t = child(s, b, BLUE);
                if (isStatic(naive, t) || naiveAny(naive, t)) continue;
                hard.push({ t, a: null });
            }
            if (hard.length) {
                if (depth >= MAX_DEPTH) res = { depth: 1, rules: hard.length, truncated: true };
                else {
                    let d = 0, truncated = false, rules = 0;
                    for (const h of hard) {
                        const first = answerOf(h.t);
                        if (first === null) { truncated = true; continue; }
                        const cands = [first, ...quickWins(h.t).filter(x => x !== first)].slice(0, 3);
                        let best: Res | null = null;
                        for (const r of cands) {
                            const sub = node(mode, child(h.t, r, RED), depth + 1);
                            if (!best || sub.depth < best.depth || (sub.depth === best.depth && sub.rules < best.rules)) { best = sub; h.a = r; }
                            if (best.depth === 0) break;
                        }
                        d = Math.max(d, best!.depth); rules += best!.rules; truncated ||= best!.truncated;
                    }
                    rules += new Set(hard.map(h => h.a)).size;
                    res = { depth: 1 + d, rules, truncated };
                }
            }
        }
        memo.set(mk, res);
        return res;
    };

    const s0 = filled(start);
    // Every first intrusion: each live cell, one per set of cells the symmetries swap. The trainer drills fewer.
    const symmetries = engine.symmetries(start);
    const rootMoves = empties(s0).filter(i => symmetries.every(map => map[i] >= i));
    const own = escapeOf(card)?.own;
    out.intrusions = rootMoves.length;
    // Phase A: classify first intrusions.
    const classes: Record<string, { b: number; t: Uint8Array; cls: string; links?: number; count?: number }[]> = {};
    for (const mode of ['and', 'or'] as const) {
        const naive = naiveSolvers[mode];
        const rootStatic = isStatic(naive, s0);
        classes[mode] = rootMoves.map(b => {
            const t = child(s0, b, BLUE);
            if (rootStatic || isStatic(naive, t)) return { b, t, cls: 'free' };
            const na = naiveAll(naive, t);
            if (na.length) return { b, t, cls: 'easy', links: Math.min(...na.map(m => linksAfter(naive, t, m))), count: na.length };
            return { b, t, cls: 'hard' };
        });
        const c = classes[mode];
        out[mode] = {
            rootStatic,
            free: c.filter(x => x.cls === 'free').length,
            easy: c.filter(x => x.cls === 'easy').length,
            hard: c.filter(x => x.cls === 'hard').length,
            easyLinks: c.filter(x => x.cls === 'easy').map(x => x.links),
            easyCount: c.filter(x => x.cls === 'easy').map(x => x.count),
            hardCells: c.filter(x => x.cls === 'hard').map(x => region.hexes[x.b]),
            hardOwn: own && c.filter(x => x.cls === 'hard').map(x => own.includes(x.b)),
            intrOwn: own && rootMoves.filter(b => own.includes(b)).length,
        };
    }
    // Phase B: answers to hard first intrusions and their cover, then depth, each within WORK.
    const W = new Map<number, number[]>();
    for (const mode of ['or', 'and'] as const) {
        const hard = classes[mode].filter(x => x.cls === 'hard');
        try {
            limit = work() + WORK;
            for (const h of hard) {
                if (!W.has(h.b)) {
                    const a = answerOf(h.t);
                    W.set(h.b, [...new Set([...(a === null ? [] : [a]), ...quickWins(h.t)])]);
                }
            }
            const cover = minCover(hard.map(h => ({ b: h.b, W: W.get(h.b)! })));
            out[mode].cover = cover.size;
            limit = work() + WORK;
            let d = 0, rules = cover.size, truncated = false;
            for (const h of hard) {
                const r = cover.set.find(x => W.get(h.b)!.includes(x));
                if (r === undefined) { truncated = true; continue; }
                const sub = node(mode, child(h.t, r, RED), 1);
                d = Math.max(d, sub.depth); rules += sub.rules; truncated ||= sub.truncated;
                out[mode].depthAtLeast = 1 + d; out[mode].rulesAtLeast = rules;
            }
            out[mode].depth = hard.length ? 1 + d : 0;
            out[mode].rules = rules;
            out[mode].truncated = truncated;
        } catch (e) {
            if (!(e instanceof OutOfWork)) throw e;
            out[mode].timeout = true;
        }
    }
    // Phase C: the answer hierarchy (learnability.md, "Answer hierarchy"). The defence goes on until
    // Red's stones form a chain of known cards, forks left out. Blue plays only the moves after which
    // Red has no easy answer. A medium answer adds a known card or a fork, or every cell of the full
    // solver's mustplay wins. Else the answer is hard: the player learns which cell of the mustplay
    // wins, and its level is 1 + the highest level of the hard answers after it. Red's strategy
    // minimises the highest level, then the number of distinct hard positions.
    const or = naiveSolvers.or;
    /**
     * How Red's stone m connects: adding only direct links, only those and bridges or edge
     * templates II, only links of known cards, or forks too; null if it does not.
     */
    const kindOf = (t: Uint8Array, m: number) => {
        chains++;
        const adds = (patterns: (p: string) => boolean) => or.threat(t, m, patterns) !== null;
        if (adds(p => p === 'direct')) return 'easy';
        if (adds(p => ['direct', 'double', 'bridge', 'edge-ii'].includes(p))) return 'bridge';
        if (adds(p => p !== 'or')) return 'card';
        return adds(() => true) ? 'fork' : null;
    };
    /** The positions asked, each with its level (0 for a medium answer) and the answer chosen. */
    type Tree = { level: number; asked: Map<string, { level: number; answer: number }> };
    const better = (a: Tree, b: Tree) => a.level < b.level || a.level === b.level && hardOf(a) < hardOf(b);
    const hardOf = (x: Tree) => [...x.asked.values()].filter(a => a.level > 0).length;
    const merge = (trees: Tree[]): Tree => ({ level: Math.max(0, ...trees.map(x => x.level)), asked: new Map(trees.flatMap(x => [...x.asked])) });
    const bridgeEasy = new Set<string>();
    /** Hard positions whose mustplay, without the cells another neighbouring cell dominates, would make them medium. */
    const dominated = new Set<string>();
    /** By Red position: the position and its candidate answers (winning cells of the mustplay, or static answers). */
    const candidates = new Map<string, { t: Uint8Array; cells: number[] }>();
    const trees = new Map<string, Tree>();
    /** Blue to move: the defence below, over every Blue move that leaves Red no easy answer. */
    const blueNode = (s: Uint8Array, moves = empties(s)): Tree => {
        const k = s.join('');
        if (!trees.has(k)) {
            tick();
            const below: Tree[] = [];
            if (!isStatic(naiveSolvers.and, s)) for (const b of moves) {
                const t = child(s, b, BLUE);
                if (isStatic(naiveSolvers.and, t)) continue;
                const answers = empties(t).map(m => ({ m, kind: kindOf(t, m) }));
                if (!answers.some(a => a.kind === 'easy')) below.push(redNode(t, answers));
            }
            trees.set(k, merge(below));
        }
        return trees.get(k)!;
    };
    /** Red to move, with no easy answer. */
    const redNode = (t: Uint8Array, answers: { m: number; kind: string | null }[]): Tree => {
        const k = t.join('');
        let answer = -1;
        const best = (cells: number[]) => {
            candidates.set(k, { t, cells });
            let tree: Tree | null = null;
            for (const m of cells) {
                const x = blueNode(child(t, m, RED));
                if (!tree || better(x, tree)) { tree = x; answer = m; }
                if (!hardOf(tree)) break;
            }
            return tree!;
        };
        const statics = answers.filter(a => a.kind !== null);
        let level = 0, below: Tree;
        if (statics.length) {
            // Chains of known cards first: nothing follows them.
            below = best(statics.sort((a, b) => +(a.kind === 'fork') - +(b.kind === 'fork')).map(a => a.m));
            if (statics.some(a => a.kind === 'bridge')) bridgeEasy.add(k);
        } else {
            const ex = full.evaluate(t.slice(), RED);
            const must = Array.isArray(ex) ? ex : empties(t);
            const wins = must.filter(m => { tick(); return full.tryRedWins(child(t, m, RED), BLUE, BUDGET) === true; });
            if (!wins.length) throw new OutOfWork();
            below = best(wins);
            if (wins.length < must.length) level = 1 + below.level;
            const kept = must.filter(m => engine.inferior(t, m) === null);
            if (level && (kept.length === 1 || kept.every(m => wins.includes(m)))) dominated.add(k);
        }
        return merge([below, { level, asked: new Map([[k, { level, answer }]]) }]);
    };
    try {
        limit = work() + TREE * WORK;
        const tree = blueNode(s0, rootMoves);
        const levels = [...tree.asked.values()].map(a => a.level);
        out.hierarchy = {
            asked: levels.length,
            hard: Array.from({ length: tree.level }, (_, i) => levels.filter(l => l === i + 1).length),
            bridgeEasy: [...tree.asked.keys()].filter(k => bridgeEasy.has(k)).length,
            dominated: [...tree.asked.keys()].filter(k => dominated.has(k)).length,
            answers: Object.fromEntries([...tree.asked].map(([k, a]) => [k, a.answer])),
        };
        // Below each position asked, the highest level and the number of hard positions after each candidate.
        limit = work() + TREE * WORK;
        const costs: Record<string, number[][]> = out.hierarchy.costs = {};
        for (const k of tree.asked.keys()) {
            const { t, cells } = candidates.get(k)!;
            costs[k] = cells.map(m => { const x = blueNode(child(t, m, RED)); return [m, x.level, hardOf(x)]; });
        }
    } catch (e) {
        if (!(e instanceof OutOfWork)) throw e;
        if (out.hierarchy) out.hierarchy.costsTimeout = true;
        else out.hierarchy = { timeout: true };
    }
};

/** Positions measured before: the result depends on the order only through the patterns known. */
const cache = new Map<string, any>();
const keyOf = (r: any) => `${r.id}/${r.arrival}/${r.known}`;
if (existsSync(CACHE)) for (const line of readFileSync(CACHE, 'utf8').split('\n').filter(Boolean)) cache.set(keyOf(JSON.parse(line)), JSON.parse(line));

const defendable = CARDS.filter(c => c.kind === 'template' || c.kind === 'pivot' || c.kind === 'escape');
const ladder = (c: Card) => c.kind === 'escape' || c.id.startsWith('ladder-creation-');
const targets = defendable.filter(c => !ids.length || ids.includes(c.id)).filter((_, i) => i % shards === shard)
    .sort((a, b) => +ladder(a) - +ladder(b));
for (const card of targets) {
    const order = CARDS.indexOf(card);
    const known = CARDS.slice(0, order);
    const patterns = JSON.stringify(known.filter(c => lemmaOf(c)).sort((a, b) => a.id < b.id ? -1 : 1).map(lemmaOf));
    const arrivals = card.kind === 'escape' ? escapeOf(card)!.drills : [...card.claims.keys()];
    for (const arrival of arrivals) {
        let out = cache.get(keyOf({ id: card.id, arrival, known: hash(patterns) }));
        if (!out) {
            out = { id: card.id, category: card.category, kind: card.kind, arrival, known: hash(patterns) };
            const cpu = process.cpuUsage();
            analyse(card, arrival, known, out);
            const { user, system } = process.cpuUsage(cpu);
            out.cpuMs = Math.round((user + system) / 1000);
            appendFileSync(CACHE, JSON.stringify(out) + '\n');
            console.log(card.id, arrival, out.cpuMs);
        }
        appendFileSync(OUT, JSON.stringify({ ...out, order }) + '\n');
    }
}
