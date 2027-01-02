import { expect, test } from 'vitest';
import { cardById, cardOf, type Entry } from './cards.js';
import catalogue from './data/catalogue.json';
import { allPatterns, CardEngine, setupOf } from './engine.js';
import { BLUE, EDGE, emptyCells, RED, Region, Solver, withStone } from './solver.js';

// Quick cards: some others take seconds.
const QUICK = ['switchback-template-2-to-4-2', 'switchback-template-3-to-5-4'].map(id => cardById.get(id)!);

test('an answer keeps a switchback when it connects the ladder to the edge with a red stone above it', { timeout: 60000 }, () => {
    for (const card of QUICK) {
        const { region, start, goal } = new CardEngine(card, []).setup;
        const stone = region.hexes[goal[0][0]];
        const capped = new Region([...region.hexes, { c: stone.c - 1, r: stone.r + 1 }], true);
        const run = new Solver(capped, [[goal[0][0], EDGE]], allPatterns());
        const turn = new Solver(region, goal, allPatterns());
        for (const block of emptyCells(start)) for (const answer of emptyCells(start).filter(i => i !== block)) {
            const state = withStone(withStone(start, block, BLUE), answer, RED);
            expect(turn.tryRedWins(state, BLUE, 5000), `${card.id} ${block} ${answer}`).toBe(run.tryRedWins(Uint8Array.of(...state, RED), BLUE, 5000));
        }
    }
});

test('a switchback joins a stone to the edge only if the stone connects with the ladder and with the ladder back', { timeout: 60000 }, () => {
    // A is e1, and B, on i1, turns the ladder back.
    const card = cardOf((catalogue as Entry[]).find(({ id }) => id === 'two-stones-on-the-fifth-row')!, () => true)!;
    const { region, start, goal } = setupOf(card);
    const solver = new Solver(region, goal, allPatterns().filter(({ id }) => id !== card.id));
    expect(solver.tryRedWins(start, BLUE, 1500)).toBe(true);
    const after = (red: [number, number][], blue: [number, number][]) => {
        const s = start.slice();
        for (const [c, r] of red) s[region.at({ c, r })!] = RED;
        for (const [c, r] of blue) s[region.at({ c, r })!] = BLUE;
        return s;
    };
    // Blue d2, Red d3, Blue e2: the ladder back from d3 would reach A, but Blue has cut A from d3.
    const cutFromLadder = after([[7, 3]], [[6, 4], [7, 4]]);
    // A is joined to the ladder stone, e4, but Blue can cut the ladder back off.
    const cutFromB = after([[6, 4], [7, 3], [8, 2]], [[7, 4], [7, 5], [6, 3], [7, 2], [8, 1]]);
    for (const s of [cutFromLadder, cutFromB]) {
        expect(solver.chain(s)).toBeNull();
        expect(solver.tryRedWins(s, BLUE, 1500)).toBe(false);
    }
});

test('what lemmas say connects Red in a switchback does, by the full solver', { timeout: 120000 }, () => {
    let several = 0, single = 0, used = 0;
    for (const card of QUICK) {
        const engine = new CardEngine(card, []);
        const { start } = engine.setup;
        const after = [start, ...emptyCells(start).flatMap(blue => emptyCells(start).filter(i => i !== blue).map(red => withStone(withStone(start, blue, BLUE), red, RED)))];
        const won = after.filter(s => engine.redWins(s, BLUE));
        for (const s of won.filter((_, k) => k % 10 === 0).reverse()) for (const lemma of engine.learn(s, emptyCells(s))) lemma.goal ? several++ : single++;
        for (const s of after.flatMap(s => emptyCells(s).map(i => withStone(s, i, BLUE)))) {
            const { chain } = engine.knownStatus(s);
            if (!chain?.links.some(({ pattern }) => pattern.startsWith('lemma-'))) continue;
            used++;
            expect(engine.redWins(s, BLUE), `${card.id} ${s.join('')}`).toBe(true);
        }
    }
    expect(Math.min(several, single)).toBeGreaterThan(3);
    expect(used).toBeGreaterThan(100);
});
