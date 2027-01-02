/* The stored answers to the first positions (data/answers/) are about the cards as they are now. */
import { expect, test, vi } from 'vitest';
import { cardById } from './cards.js';
import { type Answers, CardEngine } from './engine.js';
import { withRun } from './flanks.js';
import { cutHolds } from './reference.js';
import { RED, withStone } from './solver.js';

const stored = Object.entries(import.meta.glob<Answers>('./data/answers/*.json', { import: 'default', eager: true })).flatMap(([file, arrivals]) =>
    Object.entries(arrivals).map(([arrival, answers]) => ({ id: file.slice('./data/answers/'.length, -'.json'.length), arrival, answers })));
/** The engine of a stored exercise: an arrival, or a switchback's run. */
const engineOf = (id: string, arrival: string) => {
    const card = cardById.get(id)!;
    return arrival.includes(' ') ? new CardEngine(withRun(card, arrival), []) : new CardEngine(card, [], { arrival: Number(arrival) });
};
const SLOW = { timeout: 60000 };

test('the cards have not changed since: if one has, run prove-answers on it', SLOW, () => {
    const changed = stored.filter(({ id, arrival, answers }) =>
        !cardById.has(id) || engineOf(id, arrival).fingerprint !== answers.setup);
    expect(changed.map(({ id }) => id)).toEqual([]);
});

test.each(['toms-move', 'edge-template-v2g'])('the engine gives the stored answers of %s without a search', SLOW, id => {
    for (const { arrival, answers } of stored.filter(card => card.id === id)) {
        const engine = engineOf(id, arrival);
        engine.useAnswers(answers);
        for (const [position, { wins: [wins, all] }] of Object.entries(answers.positions)) {
            const state = Uint8Array.from(position, Number);
            expect(engine.redAnswers(state)).toEqual({ wins, unknown: [] });
            if (all && !all.includes(wins[0])) expect(engine.betterAnswers(state, wins[0])).toEqual(all);
        }
        expect(engine.full.nodes + (engine.allStones?.nodes ?? 0)).toBe(0);
    }
});

test('each stored cut answers a losing move, and holds whichever cell of each pair Red takes', SLOW, () => {
    for (const { id, arrival, answers } of stored) {
        const { region, goal } = engineOf(id, arrival).setup;
        for (const [position, { wins: [wins], cuts = [] }] of Object.entries(answers.positions)) for (const { after, ...cut } of cuts) {
            expect(after.filter(i => wins.includes(i))).toEqual([]);
            for (const i of after) expect(cutHolds(region, goal, withStone(Uint8Array.from(position, Number), i, RED), cut), `${id} ${position} ${i}`).toBe(true);
        }
    }
});

test('the solver still finds the answers stored for IV1a', SLOW, () => {
    const { arrival, answers } = stored.find(({ id }) => id === 'iv-1a')!;
    const [position, { wins: [wins] }] = Object.entries(answers.positions)[0];
    const engine = engineOf('iv-1a', arrival);
    expect(engine.redAnswers(Uint8Array.from(position, Number))).toEqual({ wins, unknown: [] });
});

test('answers stored for another goal are not used', SLOW, () => {
    const { answers } = stored.find(({ id }) => id === 'edge-template-v2g')!;
    const card = cardById.get('edge-template-v2g')!;
    const [[stone, edge]] = new CardEngine(card, []).setup.goal;
    for (const link of [[[stone, edge]], [[stone + 1, edge]]]) {
        const engine = new CardEngine(card, [], { link });
        const assume = vi.spyOn(engine.full, 'assume');
        engine.useAnswers(answers);
        expect(assume).not.toHaveBeenCalled();
    }
});
