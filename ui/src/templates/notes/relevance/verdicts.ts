/*
 * For the attacks listed by attacks.ts: whether the owner's stones still connect after the reply,
 * and if the owner had passed, by the exact solver. It sees the template and the cells next to it
 * as they are in the game; every other cell counts as the opponent's, but stones of the owner that
 * are already connected further away count as connected. Bundle it like attacks.ts, then:
 *   node build/verdicts.cjs <attacks.jsonl> <verdicts.json> [seconds per template] [ids]
 * Writes { id: { "board at": kept } }, `at` -1 for a pass: null where the solver gave up. The passes
 * come last, with as many seconds again. Without `ids`, it does every template not in the file yet. With
 * them, only those, and it tries again what the solver gave up on.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, writeFileSync } from 'fs';
import { problemById } from '../../cards.js';
import { allPatterns } from '../../engine.js';
import { type Hex, hexKey, neighbours } from '../../geometry.js';
import { BLUE, EMPTY, RED, Region, Solver } from '../../solver.js';
import { goalOf, positionOf } from '../../template.js';
import { surroundings } from './surroundings.js';

/** The positions a verdict may search: every reply gets the first, then those left the next. */
const BUDGETS = [100, 2000, 20000];
const [source, out, seconds = '60', ...again] = process.argv.slice(2);

const asked = new Map<string, Map<string, { count: number; board: string; at: number }>>();
// The file is longer than the longest string.
const file = openSync(source, 'r');
const buffer = Buffer.alloc(1 << 24);
let rest = '';
for (let size; (size = readSync(file, buffer)) > 0;) {
    const lines = (rest + buffer.toString('latin1', 0, size)).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
        const { id, reply, board, at } = JSON.parse(line);
        if (reply === null) continue;
        if (!asked.has(id)) asked.set(id, new Map());
        const key = `${board} ${at}`;
        const entry = asked.get(id)!.get(key) ?? { count: 0, board, at };
        entry.count++;
        asked.get(id)!.set(key, entry);
    }
}
closeSync(file);

/** Whether the board `a` is at least as good for the owner as `b`, cell by cell, joined groups included. */
const atLeast = (a: string, b: string) => {
    const same = new Map<string, string>();
    for (let i = 0; i < b.length; i++) {
        if (b[i] === 'x') continue;
        if (a[i] === 'x') return false;
        if (b[i] === '.') continue;
        if (a[i] === '.' || (same.get(b[i]) ?? (b[i] === 'e' ? 'e' : a[i])) !== a[i]) return false;
        same.set(b[i], a[i]);
    }
    return true;
};

const result = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
const total = (id: string) => [...asked.get(id)!.values()].reduce((sum, { count }) => sum + count, 0);
/** A red stone on the 1st row, apart from the rest: what is connected to the edge further away is joined to it. */
const ANCHOR: Hex = { c: 1000, r: 1 };
for (const id of (again.length ? again : [...asked.keys()].filter(id => !(id in result))).sort((a, b) => total(b) - total(a))) {
    const card = problemById.get(id)!;
    const cells = surroundings(card);
    const positions = card.claims.map((_, claim) => positionOf(card, claim));
    const { edge, region: { length: own } } = positions[0];
    const index = new Map(cells.map((h, i) => [hexKey(h), i]));
    const near = cells.map(h => neighbours(h).flatMap(n => index.get(hexKey(n)) ?? []));

    /** The owner's groups that only join further away: a cell of each part. */
    const joinedFurther = (board: string) => {
        const parts = new Map<string, number[]>();
        const seen = new Set<number>();
        [...board].forEach((name, i) => {
            if ('.x'.includes(name) || seen.has(i)) return;
            const part = [i];
            seen.add(i);
            for (const j of part) for (const k of near[j]) if (board[k] === name && !seen.has(k)) { seen.add(k); part.push(k); }
            if (edge && name === 'e' && part.some(j => cells[j].r === 1)) return;
            if (!parts.has(name)) parts.set(name, []);
            parts.get(name)!.push(i);
        });
        return [...parts].filter(([name, list]) => list.length > 1 || edge && name === 'e');
    };
    const known: Record<string, boolean | null> = {};
    const solvers = new Map<string, Solver[]>();
    const solversOf = (board: string) => {
        const joined = joinedFurther(board);
        const key = JSON.stringify(joined);
        if (!solvers.has(key)) {
            if (solvers.size > 300) solvers.clear();
            const region = new Region(edge ? [...cells, ANCHOR] : cells, edge,
                [...positions[0].joined, ...joined.map(([name, list]) => [...list.map(i => cells[i]), ...edge && name === 'e' ? [ANCHOR] : []])]);
            solvers.set(key, positions.map(position => new Solver(region, goalOf(position, region), allPatterns())));
        }
        return solvers.get(key)!;
    };
    const started = Date.now();
    let deadline = started + Number(seconds) * 1000;
    /** Boards by their verdict, and those the solver gave up on, with the budget it had. */
    const settled = new Map<boolean, string[]>([[true, []], [false, []]]);
    const verdicts = new Map<string, boolean>();
    const tried = new Map<string, number>();
    const judge = (board: string, budget: number): boolean | null => {
        if (verdicts.has(board)) return verdicts.get(board)!;
        let verdict: boolean | undefined;
        // A board at least as good for the owner as a connected one is connected, and the other way round.
        if (settled.get(false)!.some(better => atLeast(better, board))) verdict = false;
        else if (settled.get(true)!.some(worse => atLeast(board, worse))) verdict = true;
        else if ((tried.get(board) ?? 0) < budget && Date.now() < deadline) {
            tried.set(board, budget);
            const s = Uint8Array.from([...board, ...edge ? ['e'] : []], name => name === '.' ? EMPTY : name === 'x' ? BLUE : RED);
            // A card with several claims keeps its promise if one of them still holds.
            const answers = solversOf(board).map(solver => solver.tryRedWins(s, BLUE, budget));
            verdict = answers.includes(true) ? true : answers.includes(undefined) ? undefined : false;
            if (verdict !== undefined) settled.get(verdict)!.push(board);
        }
        if (verdict === undefined) return null;
        verdicts.set(board, verdict);
        return verdict;
    };
    const played = (board: string, at: number) => at < 0 ? board : `${board.slice(0, at)}!${board.slice(at + 1)}`;
    for (const [key, verdict] of Object.entries<boolean | null>(result[id] ?? {})) {
        const [board, at] = key.split(' ');
        const after = played(board, Number(at));
        if (verdict === null || verdicts.has(after)) continue;
        verdicts.set(after, verdict);
        settled.get(verdict)!.push(after);
    }
    // Replies inside the template first, as the note relies on them most.
    const inside = ({ at }: { at: number }) => Number(at >= 0 && at < own);
    const list = [...asked.get(id)!.values()].sort((a, b) => inside(b) - inside(a) || b.count - a.count);
    for (const budget of BUDGETS) for (const { board, at } of list) {
        const after = played(board, at);
        // One loss without the opponent's stones around the template settles many boards at once.
        if (budget > BUDGETS[1] && judge(after, 0) === null) judge(after.slice(0, own) + after.slice(own).replaceAll('x', '.'), budget);
        judge(after, budget);
    }
    deadline = Date.now() + Number(seconds) * 1000;
    for (const { board, at } of list) {
        const kept = judge(played(board, at), 0);
        known[`${board} ${at}`] = kept;
        // If the reply loses, so would a pass.
        if (kept && at >= 0) known[`${board} -1`] ??= judge(board, BUDGETS[1]);
    }
    result[id] = known;
    writeFileSync(out, JSON.stringify(result));
    const lost = list.filter(({ board, at }) => known[`${board} ${at}`] === null);
    console.log(`${id}: ${total(id)} replies, ${lost.reduce((sum, { count }) => sum + count, 0)} undecided, ${list.length} boards, ${solvers.size} solvers, ${Math.round((Date.now() - started) / 1000)} s`);
}
