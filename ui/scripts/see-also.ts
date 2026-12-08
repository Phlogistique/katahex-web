/*
 * Finds, for each proven template, the smaller templates its proof ends on, and stores them as
 * the card's "See also" in src/templates/data/see-also.json. The proof (proofs.json, from
 * scripts/prove-catalogue.ts) gives Red's answer in every position; Blue tries every move the
 * mustplay leaves, and each line ends where templates whose carriers do not overlap connect Red,
 * or where Red has two such threats that do not overlap. Templates of at most two empty cells,
 * like the bridge, end nearly every line, so they are left out. Run from ui/:
 *   npx esbuild scripts/see-also.ts --bundle --platform=node --outfile=/tmp/see-also.cjs && node /tmp/see-also.cjs
 */
import { writeFileSync } from 'fs';
import { CARDS, cardById, problemById } from '../src/templates/cards.js';
import proofs from '../src/templates/data/proofs.json';
import { lemmaOf, setupOf, type TemplateProofs } from '../src/templates/engine.js';
import { BLUE, type Chain, type Colour, EMPTY, RED, Solver } from '../src/templates/solver.js';

/** Two common empty neighbours, and templates of at most two empty cells. */
const common = (id: string) => {
    const card = cardById.get(id);
    return !card || card.kind === 'template' && setupOf(card).start.filter(c => c === EMPTY).length <= 2;
};
const seeAlso: Record<string, string[]> = {};
for (const [id, { library, valid }] of Object.entries(proofs as Record<string, TemplateProofs>)) {
    const card = cardById.get(id);
    if (!card || card.kind !== 'template') continue;
    const { region, start, goal } = setupOf(card);
    const solver = new Solver(region, goal, library.map(other => lemmaOf(problemById.get(other)!)!));
    // The search's own steps, as checkProof walks them.
    const { expand, child, filled } = solver as unknown as {
        expand(s: Uint8Array, mover: Colour): boolean | number[];
        child(s: Uint8Array, m: number, mover: Colour): Uint8Array;
        filled(s: Uint8Array): Uint8Array;
    };
    const used = new Map<string, number>();
    const add = (chain: Chain | null) => chain?.links.forEach(link => used.set(link.pattern, (used.get(link.pattern) ?? 0) + 1));
    const threat = (s: Uint8Array, m: number) => {
        const t = s.slice();
        t[m] = RED;
        return solver.connected(t) ? { carrier: [], links: [] } : solver.chain(t);
    };
    const seen = new Set<string>();
    const walk = (s: Uint8Array, mover: Colour) => {
        const key = [...s].join('') + mover;
        if (seen.has(key)) return;
        seen.add(key);
        const moves = expand.call(solver, s, mover);
        if (moves === true) {
            if (solver.connected(s)) return;
            const chain = solver.chain(s);
            if (chain) return add(chain);
            const threats = [...s.keys()].filter(m => s[m] === EMPTY).map(m => ({ m, chain: threat(s, m) })).filter(t => t.chain);
            if (mover === RED) return add(threats[0].chain);
            used.set('fork', (used.get('fork') ?? 0) + 1);
            threats.forEach(t => add(t.chain));
            return;
        }
        if (moves === false) throw new Error(`${id}: the proof loses`);
        const diff = [...s.keys()].filter(i => s[i] !== start[i]).map(i => `${i}${s[i] === RED ? 'R' : 'B'}`).join(' ');
        if (mover === RED) walk(child.call(solver, s, valid[diff], RED), BLUE);
        else moves.forEach(m => walk(child.call(solver, s, m, BLUE), RED));
    };
    walk(filled.call(solver, start), BLUE);
    const ids = [...used].filter(([other]) => !common(other) && other !== id).sort((a, b) => b[1] - a[1]).map(([other]) => other);
    if (ids.length) seeAlso[id] = ids;
    console.log(id, ids.join(', ') || '-');
}
console.log(Object.keys(seeAlso).length, 'of', CARDS.filter(card => card.kind === 'template').length);
writeFileSync('src/templates/data/see-also.json', `${JSON.stringify(seeAlso, null, 1)}\n`);
