/*
 * Writes src/templates/notes/quality-campaign/alternatives.json: for each template, pivot and
 * ladder escape card, and each of its first intrusions that the naive player who reads forks
 * (learnability.md) answers when it knows every other card, the minimal sets of cards that let it
 * answer. Knowing all the cards of any one set is enough. A card in every set of an intrusion is
 * necessary. notes/quality-campaign/order.py places cards so that a set comes before the card.
 *   npm run script alternatives -- [ids...]   (with ids: print only; the progress goes to stderr)
 *
 * The sets are enumerated exactly: the first chain found gives a set, made minimal by dropping
 * its cards one at a time; then each of its cards is forgotten in turn and the search goes on.
 * Every minimal set is found, since some card of each set found is outside it, unless the search
 * stops at MAX_TRIES (counted in the output).
 */
import { writeFileSync } from 'fs';
import { type Card, CARDS } from '../src/templates/cards.js';
import { CardEngine, lemmaOf } from '../src/templates/engine.js';
import { escapeOf } from '../src/templates/ladders.js';
import { BLUE, EMPTY, type Pattern, placePatterns, RED, Solver } from '../src/templates/solver.js';

const ids = process.argv.slice(2);
const patterns = new Map(CARDS.map(c => [c.id, lemmaOf(c)]).filter((e): e is [string, Pattern] => e[1] !== null));
/** The most positions of knowledge an intrusion's search may try before it stops. */
const MAX_TRIES = 32;
let stopped = 0;

/** The alternatives of each first intrusion of one defence position, null where the player cannot answer. */
const alternativesOf = (card: Card, arrival: number): (string[][] | null)[] => {
    const engine = new CardEngine(card, [], undefined, undefined, arrival);
    const full = (engine as any).full as Solver;
    const { region, goal, start } = engine.setup;
    const child = (s: Uint8Array, m: number, c: number) => { const t = s.slice(); t[m] = c; full.fillDead(t); return t; };
    const root = start.slice();
    full.fillDead(root);
    // Only the cards that fit in the region matter.
    const fits = [...new Set(placePatterns(region, [...patterns.values()]).map(i => i.pattern))].filter(id => id !== card.id).sort();
    const solvers = new Map<string, Solver>();
    const solverOf = (known: string[]) => {
        const key = known.join();
        if (!solvers.has(key)) {
            // Solvers are large: keep only the latest.
            if (solvers.size >= 16) solvers.clear();
            solvers.set(key, new Solver(region, goal, known.map(id => patterns.get(id)!), true));
        }
        return solvers.get(key)!;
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
    // Every first intrusion: each live cell, one per set of cells the symmetries swap. The trainer drills fewer.
    const symmetries: number[][] = (engine as any).symmetries(start);
    return [...root.keys()].filter(i => root[i] === EMPTY && symmetries.every(map => map[i] >= i)).map(b => {
        const t = child(root, b, BLUE);
        // Before Blue moves, after, or after one of Red's answers. Knowing less, no other position connects.
        const states = [root, t, ...[...t.keys()].filter(m => t[m] === EMPTY).map(m => child(t, m, RED))].filter(s => answer([s], fits));
        if (!states.length) return null;
        const sets: string[][] = [];
        const seen = new Set<string>();
        const search = (forgotten: string[]) => {
            const key = forgotten.slice().sort().join();
            if (seen.has(key)) return;
            if (seen.size >= MAX_TRIES) { stopped++; return; }
            seen.add(key);
            let set = answer(states, fits.filter(id => !forgotten.includes(id)));
            if (!set) return;
            for (const id of set) if (answer(states, set.filter(x => x !== id))) set = set.filter(x => x !== id);
            if (!sets.some(s => s.join() === set!.join())) sets.push(set);
            for (const id of set) search([...forgotten, id]);
        };
        search([]);
        return sets;
    });
};

const defendable = CARDS.filter(c => c.kind === 'template' || c.kind === 'pivot' || c.kind === 'escape');
const lines: string[] = [];
for (const card of ids.length ? defendable.filter(c => ids.includes(c.id)) : defendable) {
    const arrivals = card.kind === 'escape' ? escapeOf(card)!.drills : [...card.claims.keys()];
    const intrusions = arrivals.flatMap(arrival => alternativesOf(card, arrival));
    lines.push(`${JSON.stringify(card.id)}: ${JSON.stringify(intrusions)}`);
    const necessary = [...new Set(intrusions.flatMap(sets => sets ? sets[0].filter(id => sets.every(s => s.includes(id))) : []))];
    console.log(lines.at(-1));
    console.error(card.id, intrusions.length, 'intrusions,', stopped, 'searches stopped so far,', Math.round(process.cpuUsage().user / 1e6), 's,', intrusions.filter(s => s).map(s => s!.length).join(' '), 'sets; needs', necessary.join(' '));
}
if (!ids.length) writeFileSync('src/templates/notes/quality-campaign/alternatives.json', `{\n${lines.join(',\n')}\n}\n`);
