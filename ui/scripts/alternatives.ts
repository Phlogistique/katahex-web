/*
 * Writes src/templates/notes/quality-campaign/alternatives.json: for each template, pivot and
 * ladder escape card, and each intrusion of its defence that the naive player who reads forks
 * (learnability.md) answers when it knows every other card, the minimal sets of cards that let it
 * answer. Knowing all the cards of any one set is enough. A card in every set of an intrusion is
 * necessary. Where the player must memorise Red's answer, the intrusions after it are listed too.
 * notes/quality-campaign/order.py places cards so that a set comes before the card.
 *   npm run script alternatives -- [ids...]   (with ids: print only; the progress goes to stderr)
 *
 * The sets are enumerated exactly: the first chain found gives a set, made minimal by dropping
 * its cards one at a time; then each of its cards is forgotten in turn and the search goes on.
 * Every minimal set is found, since some card of each set found is outside it, unless the search
 * stops at MAX_TRIES, or DEEP_TRIES below the first intrusions (counted in the output).
 */
import { readFileSync, writeFileSync } from 'fs';
import { type Card, CARDS } from '../src/templates/cards.js';
import { CardEngine, lemmaOf } from '../src/templates/engine.js';
import { escapeOf } from '../src/templates/ladders.js';
import { BLUE, EMPTY, type Pattern, placePatterns, RED, Solver } from '../src/templates/solver.js';

const ids = process.argv.slice(2);
const patterns = new Map(CARDS.map(c => [c.id, lemmaOf(c)]).filter((e): e is [string, Pattern] => e[1] !== null));
/** The most positions of knowledge an intrusion's search may try before it stops, at the first level and below. */
const MAX_TRIES = 32, DEEP_TRIES = 4;
/** Cards nobody can learn: order.py puts them last, so what follows their hard intrusions does not matter. */
const unlearnable = new Set(readFileSync('src/templates/notes/quality-campaign/learnability-cards.txt', 'utf8').split('\n')
    .filter(line => line.endsWith(' effort=None')).map(line => line.slice(11).split(' ')[0]));
let stopped = 0;
/** The measure's depth cap and the full solver's budget, as in learnability.ts. */
const LEVELS = 3, BUDGET = 20000;
/** An intrusion's minimal sets, or Blue's intrusions after Red's answer, or null where the player cannot answer. */
type Entry = string[][] | null | { after: Entry[] };

/** The entries of the first intrusions of one defence position. */
const alternativesOf = (card: Card, arrival: number): Entry[] => {
    const engine = new CardEngine(card, [], { arrival });
    const { full } = engine;
    const { region, goal, start } = engine.setup;
    const child = (s: Uint8Array, m: number, c: number) => { const t = s.slice(); t[m] = c; full.fillDead(t); return t; };
    const root = start.slice();
    full.fillDead(root);
    // Only the cards that fit in the region matter.
    const fits = [...new Set(placePatterns(region, [...patterns.values()]).map(i => i.pattern))].filter(id => id !== card.id).sort();
    const solvers = new Map<string, Solver>();
    const solverOf = (known: string[]) => {
        const key = known.join();
        const solver = solvers.get(key) ?? new Solver(region, goal, known.map(id => patterns.get(id)!), true);
        // Solvers are large: keep the most recently used.
        solvers.delete(key);
        solvers.set(key, solver);
        if (solvers.size > 256) solvers.delete(solvers.keys().next().value!);
        return solver;
    };
    /** The cards of a chain that connects Red in one of the positions `states`, knowing `known`, or null. */
    const answer = (states: Uint8Array[], known: string[]): string[] | null => {
        const naive = solverOf(known);
        for (const s of states) {
            if (naive.connected(s)) return [];
            const chain = naive.chain(s);
            if (!chain) continue;
            const used = new Set(chain.links.map(link => link.pattern).filter(id => patterns.has(id)));
            // A fork's threats are not named: take every card that fits inside it, then drop those it does not need.
            for (const link of chain.links.filter(link => link.pattern === 'or')) {
                const cells = new Set(link.carrier);
                for (const i of naive.library.instances) {
                    if ([...i.red, ...i.helpers, ...i.carrier].every(j => s[j] !== BLUE) && i.carrier.every(j => s[j] !== EMPTY || cells.has(j))) used.add(i.pattern);
                }
            }
            return [...used].sort();
        }
        return null;
    };
    /** The minimal sets of cards with which one of `states` connects. */
    const setsOf = (states: Uint8Array[], tries: number): string[][] => {
        const sets: string[][] = [];
        const seen = new Set<string>();
        const search = (forgotten: string[]) => {
            const key = forgotten.slice().sort().join();
            if (seen.has(key)) return;
            if (seen.size >= tries) { stopped++; return; }
            seen.add(key);
            let set = answer(states, fits.filter(id => !forgotten.includes(id)));
            if (!set) return;
            for (const id of set) if (answer(states, set.filter(x => x !== id))) set = set.filter(x => x !== id);
            if (!sets.some(s => s.join() === set!.join())) sets.push(set);
            for (const id of set) search([...forgotten, id]);
        };
        search([]);
        // The solver does not always find a chain with fewer cards, so a set found may hold another.
        return sets.filter(s => !sets.some(o => o !== s && o.every(id => s.includes(id))));
    };
    const empties = (s: Uint8Array) => [...s.keys()].filter(i => s[i] === EMPTY);
    /**
     * Blue's intrusions `cells` into `s`, at `level` of the defence. Where the player cannot answer
     * even knowing every card, Red plays the full solver's answer, and the entry lists Blue's
     * intrusions after it, down to the measure's depth.
     */
    const entries = (s: Uint8Array, cells: number[], level: number): Entry[] => cells.map(b => {
        const t = child(s, b, BLUE);
        // Before Blue moves, after, or after one of Red's answers. Knowing less, no other position connects.
        const all = [s, t, ...empties(t).map(m => child(t, m, RED))];
        if (answer(all, [])) return [[]];
        const states = all.filter(x => answer([x], fits));
        if (states.length) return setsOf(states, level === 1 ? MAX_TRIES : DEEP_TRIES);
        if (level >= LEVELS || unlearnable.has(card.id)) return null;
        let r = empties(t).find(m => { const u = child(t, m, RED); return full.connected(u) || full.chain(u) !== null; });
        if (r === undefined && full.tryRedWins(t, RED, BUDGET) === true) r = full.proofOf(t, RED)[''];
        if (r === undefined) return null;
        const u = child(t, r, RED);
        return { after: entries(u, empties(u), level + 1) };
    });
    // Every first intrusion: each live cell, one per set of cells the symmetries swap. The trainer drills fewer.
    const symmetries = engine.symmetries(start);
    return entries(root, empties(root).filter(i => symmetries.every(map => map[i] >= i)), 1);
};

const defendable = CARDS.filter(c => c.kind === 'template' || c.kind === 'pivot' || c.kind === 'escape');
const lines: string[] = [];
for (const card of ids.length ? defendable.filter(c => ids.includes(c.id)) : defendable) {
    const arrivals = card.kind === 'escape' ? escapeOf(card)!.drills : [...card.claims.keys()];
    const intrusions = arrivals.flatMap(arrival => alternativesOf(card, arrival));
    lines.push(`${JSON.stringify(card.id)}: ${JSON.stringify(intrusions)}`);
    const answered = (es: Entry[]): string[][][] => es.flatMap(e => e === null ? [] : Array.isArray(e) ? [e] : answered(e.after));
    const necessary = [...new Set(answered(intrusions).flatMap(sets => sets[0].filter(id => sets.every(s => s.includes(id)))))];
    console.log(lines.at(-1));
    console.error(card.id, intrusions.length, 'first intrusions,', answered(intrusions).length, 'answered,', stopped, 'searches stopped so far,', Math.round(process.cpuUsage().user / 1e6), 's; needs', necessary.join(' '));
}
if (!ids.length) writeFileSync('src/templates/notes/quality-campaign/alternatives.json', `{\n${lines.join(',\n')}\n}\n`);
