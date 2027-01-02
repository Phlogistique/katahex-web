/*
 * Which templates real wins go through, whichever proof one picks, for ../wins.md. From ui/:
 *   npx esbuild src/templates/notes/relevance/wins.ts --bundle --platform=node --outfile=build/wins.cjs
 *   node build/wins.cjs <export.json.gz> <wins.jsonl> [every k-th win] [which of them] [indispensable every l-th win]
 *
 * For each win of data/static-wins-humans-games.jsonl: the position of its first static win, or the
 * next one after a move of the winner where they hold a chain, if the first is a win by threats only. One line per win:
 *   - later: moves from the first static win to that position; null if there is no such position;
 *   - possible: the templates on the board that some winning chain goes through;
 *   - simpler: for each of these, a link with fewer empty cells that joins at least the same groups in some winning
 *     chain; null if some placement of the template has none;
 *   - indispensable: those of them without which no static win is left; null where not looked for;
 *   - threats: templates not among these that only appear after one more move, in a link of threats (the OR
 *     rule, a pivot) that some winning chain goes through. The solver picks the threats, so some are missing;
 *   - unsure: those for which the search gave up.
 *
 * A chain is a path of links, from one edge of the winner to the other: the links share no empty cell, and
 * no link is useless, as each only meets the one before and the one after. A template counts only if no
 * links inside its cells do its job in the path with fewer cells. Cards whose stones are joined outside the
 * diagram are not in the solver's library: here they are a link if other links join those stones.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { problemById } from '../../cards.js';
import { allPatterns } from '../../engine.js';
import { ALL_SYMMETRIES, type Hex, hexKey } from '../../geometry.js';
import { BLUE, EDGE, EMPTY, linkPath, type Pattern, RED, redGroups, Solver } from '../../solver.js';
import { boardOf, proof, replay } from '../../staticWin.js';
import { patternOf, positionOf } from '../../template.js';

const MAX_LINKS = 8;
/** Steps the search for a path through one template may take. */
const STEPS = 20000;
const FLANK = 'capped-flank-long';

interface Link { groups: number[]; carrier: number[]; pattern: string; creation?: string; parts?: string[] }

const [source, out, every = '1', rest = '0', check = '1'] = process.argv.slice(2);
const wins = readFileSync('src/templates/data/static-wins-humans-games.jsonl', 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
    .filter(win => win.before !== undefined).filter((_, i) => i % Number(every) === Number(rest));
const games = new Map((JSON.parse(gunzipSync(readFileSync(source)).toString()) as any[]).map(game => [game.id, game]));

/** Cards that take stones as joined outside the diagram, as templates that join them all. */
const outside: Pattern[] = [...problemById.values()].filter(card => card.kind === 'template')
    .map(card => ({ card, position: positionOf(card) }))
    .filter(({ position }) => !position.ladders.length && position.joined.some(group => group.length > 1))
    .map(({ card, position }) => patternOf(card.id, position));

/** The patterns with the same shape, by pattern. Two common empty neighbours are a bridge, an edge template II or the shortest flank. */
const sameShape = (() => {
    const shapes = new Map<string, string[]>();
    for (const p of allPatterns()) {
        if (p.kind !== 'template') continue;
        const key = ALL_SYMMETRIES.map(symmetry => {
            const lists = [p.red, p.helpers ?? [], p.carrier].map(hexes => hexes.map(symmetry));
            const all = lists.flat();
            const c = Math.min(...all.map(h => h.c)), r = Math.min(...all.map(h => h.r));
            return JSON.stringify([p.edge, lists.map(hexes => hexes.map((h: Hex) => hexKey({ c: h.c - c, r: h.r - r })).sort())]);
        }).sort()[0];
        shapes.set(key, [...shapes.get(key) ?? [], p.id]);
    }
    return new Map([...shapes.values()].flatMap(ids => ids.map(id => [id, ['bridge', 'edge-ii'].includes(id) ? [...ids, 'double', FLANK] : ids] as const)));
})();

const templates = new Set(allPatterns().filter(p => p.kind === 'template').map(p => p.id));

const outsideSolvers = new Map<number, Solver>();

/**
 * The links of a position. The winner's first edge is a row of stones for the solver, which also places
 * templates with these as stones: I leave those out, as the same template stands the right way up on the edge.
 * Of the templates that join the same groups through the same cells, only what a player sees stays: a
 * template without an edge where the cells touch no edge, then the one with the fewest stones.
 */
const linksOf = (solver: any, s: Uint8Array, group: Int32Array): Link[] => {
    const { region } = solver;
    const wall = region.hexes[region.top].r;
    const all = (solver.links(s, group) as Link[]).filter(link => link.carrier.length);
    const board = solver.board(s, group);
    const fits = [...board.fits, ...solver.lemmaLibrary ? solver.fits(board, solver.lemmaLibrary) : []]
        .filter(fit => fit.holds && fit.groups.length > 1 && fit.carrier.length && !fit.instance.red.some((i: number) => region.hexes[i].r === wall));
    const strange = ({ instance, carrier }: any) =>
        (instance.edge && !carrier.some((i: number) => region.onEdge[i] || region.hexes[i].r === wall - 1) ? 100 : 0) + instance.red.length;
    const keyOf = ({ groups, carrier }: Link) => `${[...groups].sort()} ${[...carrier].sort()}`;
    const best = new Map<string, number>();
    for (const fit of fits) best.set(keyOf(fit), Math.min(best.get(keyOf(fit)) ?? Infinity, strange(fit)));
    return [
        ...fits.filter(fit => strange(fit) === best.get(keyOf(fit))).map(({ instance, groups, carrier }) => ({ groups, carrier, pattern: instance.pattern })),
        ...all.filter(link => !templates.has(link.pattern)),
    ];
};

/** Whether a path of links from `top` to `bottom` goes through `link`, as the header says; undefined if the search gave up. */
const through = (link: Link, links: Link[], size: number, top: number, bottom: number): boolean | undefined => {
    const own = new Set(link.carrier);
    const free = links.filter(l => l !== link && !l.carrier.some(i => own.has(i)));
    const byGroup = new Map<number, Link[]>();
    for (const l of [...free, link]) for (const g of l.groups) byGroup.set(g, [...byGroup.get(g) ?? [], l]);
    /** The fewest links from a group to `to`, overlaps allowed, without `link`. */
    const distances = (to: number[]) => {
        const distance = new Map(to.map(g => [g, 0]));
        for (const [g, d] of distance) for (const l of byGroup.get(g) ?? []) if (l !== link) for (const h of l.groups) if (!distance.has(h)) distance.set(h, d + 1);
        return distance;
    };
    const toEnd = distances([bottom]);
    const toLink = distances(link.groups);
    const ahead = Math.min(...link.groups.map(g => toEnd.get(g) ?? Infinity));
    if (ahead === Infinity || !toLink.has(top)) return false;
    const inside = links.filter(l => l !== link && l.carrier.length < own.size && l.carrier.every(i => own.has(i)));
    const jobs = new Map<string, boolean>();
    /** Whether links inside the template join one of the groups `from` to one of `to` with fewer cells. */
    const wasteful = (from: number[], to: number[]) => {
        const key = `${from} ${to}`;
        if (!jobs.has(key)) jobs.set(key, link.carrier.some(c => linkPath(inside.filter(l => !l.carrier.includes(c)), size, MAX_LINKS, from, reached => to.some(g => reached[g])) !== null));
        return jobs.get(key)!;
    };
    let steps = 0;
    const used = new Set<number>();
    const visited = new Set([top]);
    // `at`: the groups the last link added. `entry`: where the path entered the template.
    const search = (at: number[], left: number, passed: boolean, entry: number[], last: boolean): boolean => {
        if (passed && at.includes(bottom)) return !last || !wasteful(entry, [bottom]);
        if (++steps > STEPS) return false;
        for (const g of at) for (const next of byGroup.get(g) ?? []) {
            if (next === link && passed) continue;
            const shared = next.groups.filter(h => visited.has(h));
            if (shared.some(h => !at.includes(h)) || next.groups.length === shared.length) continue;
            const added = next.groups.filter(h => !visited.has(h));
            const through = passed || next === link;
            if (!through && added.includes(bottom)) continue;
            const needs = through ? Math.min(...added.map(h => toEnd.get(h) ?? Infinity)) : Math.min(...added.map(h => toLink.get(h) ?? Infinity)) + 1 + ahead;
            if (needs > left - 1 || next.carrier.some(i => used.has(i)) || last && wasteful(entry, shared)) continue;
            next.carrier.forEach(i => used.add(i));
            added.forEach(h => visited.add(h));
            const found = search(added, left - 1, through, next === link ? shared : entry, next === link);
            next.carrier.forEach(i => used.delete(i));
            added.forEach(h => visited.delete(h));
            if (found) return true;
        }
        return false;
    };
    for (let length = 1; length <= MAX_LINKS; length++) if (search([top], length, false, [], false)) return true;
    return steps > STEPS ? undefined : false;
};

const measure = (win: any, checked: boolean) => {
    const game = games.get(win.id);
    const n: number = game.boardsize;
    const moves: string[] = game.moves.split(' ');
    const { owner, time } = replay(n, moves);
    const { solver, cell } = boardOf(n);
    const { region } = solver;
    const blue = win.player === 'blue';
    const s = new Uint8Array(region.size).fill(RED);
    const first = moves.length - win.before;
    let k = first;
    for (; k <= moves.length; k++) {
        // The winner has just moved, or the game is over.
        if (k < moves.length && k > first && k % 2 === (blue ? 1 : 0)) continue;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const at = x + y * n;
            s[cell(x + 1, y + 1, blue)] = owner[at] && time[at] < k ? (owner[at] === (blue ? 2 : 1) ? RED : BLUE) : EMPTY;
        }
        if (solver.connection(s, MAX_LINKS)) break;
    }
    if (k > moves.length) return { id: win.id, later: null };
    const result = { id: win.id, later: k - first, possible: [] as string[], simpler: {} as Record<string, string | null>, threats: [] as string[], indispensable: checked ? [] as string[] : null, unsure: [] as string[] };
    if (solver.connected(s)) return result;
    const group = redGroups(region, s);
    const [top, bottom, size] = [group[region.top!], region.size, region.size + 1];
    const links = linksOf(solver, s, group);
    if (!outsideSolvers.has(n)) outsideSolvers.set(n, new Solver(region, [[region.top!, EDGE]], outside));
    for (const { instance, groups, carrier } of outsideSolvers.get(n)!.joining(s)) {
        if (instance.red.some(i => region.hexes[i].r === region.hexes[region.top!].r)) continue;
        // The stones, already one group, or joined by links outside the template and not through its edge.
        const stones = [...new Set(instance.red.map(i => group[i]))];
        const edges = groups.filter(g => !stones.includes(g));
        const clear = links.filter(l => !l.carrier.some(i => carrier.includes(i)) && !l.groups.some(g => edges.includes(g)));
        const join = linkPath(clear, size, 4, [stones[0]], reached => stones.every(g => reached[g]));
        if (join) links.push({ pattern: instance.pattern, groups, carrier: [...carrier, ...join.flatMap(l => l.carrier)] });
    }
    const byName = new Map<string, Link[]>();
    for (const link of links) for (const name of [link.pattern, link.creation]) if (name && !['or', 'double'].includes(name) && (name !== FLANK || link.carrier.length > 2)) byName.set(name, [...byName.get(name) ?? [], link]);
    for (const [name, its] of byName) {
        const answers = its.map(link => through(link, links, size, top, bottom));
        if (!answers.includes(true)) {
            if (answers.includes(undefined)) result.unsure.push(name);
            continue;
        }
        result.possible.push(name);
        const simpler = its.filter((_, i) => answers[i]).map(link => links
            .filter(other => other.carrier.length < link.carrier.length && link.groups.every(g => other.groups.includes(g)))
            .sort((a, b) => a.carrier.length - b.carrier.length)
            .find(other => through(other, links, size, top, bottom)));
        result.simpler[name] = simpler.every(Boolean) ? simpler[0]!.pattern : null;
        const without = new Set(sameShape.get(name) ?? [name]);
        if (!checked || outside.some(p => p.id === name)) continue;
        solver.restrict(pattern => !without.has(pattern));
        const empties = [...s.keys()].filter(i => s[i] === EMPTY);
        if (!proof(solver, s, empties, k % 2 === (blue ? 1 : 0))) result.indispensable!.push(name);
        solver.restrict();
    }
    const parts = new Set<string>();
    for (const link of links) if (link.parts?.some(part => !parts.has(part)) && through(link, links, size, top, bottom)) link.parts.forEach(part => parts.add(part));
    result.threats = [...parts].filter(part => !result.possible.includes(part));
    return result;
};

writeFileSync(out, '');
const started = Date.now();
wins.forEach((win, i) => {
    appendFileSync(out, `${JSON.stringify(measure(win, i % Number(check) === 0))}\n`);
    if (i % 500 === 499) console.log(`${i + 1} / ${wins.length}, ${Math.round((Date.now() - started) / 1000)} s`);
});
