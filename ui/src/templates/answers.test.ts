/* The stored answers to the first positions (data/answers/) are about the cards as they are now. */
import { expect, test, vi } from 'vitest';
import { type Card, cardById } from './cards.js';
import { type Answers, CardEngine, defenceSetupOf, everyStoneOf, fingerprintOf } from './engine.js';
import { withRun } from './flanks.js';
import { cutHolds } from './reference.js';
import { RED, withStone } from './solver.js';

const stored = Object.entries(import.meta.glob<Answers>('./data/answers/*.json', { import: 'default', eager: true })).flatMap(([file, arrivals]) =>
    Object.entries(arrivals).map(([arrival, answers]) => ({ id: file.slice('./data/answers/'.length, -'.json'.length), arrival, answers })));
/** The card and arrival of a stored exercise: an arrival, or a switchback's run. */
const exerciseOf = (id: string, arrival: string): [Card, number] => {
    const card = cardById.get(id)!;
    return arrival.includes(' ') ? [withRun(card, arrival), 0] : [card, Number(arrival)];
};
const engineOf = (id: string, name: string) => {
    const [card, arrival] = exerciseOf(id, name);
    return new CardEngine(card, [], { arrival });
};
const SLOW = { timeout: 60000 };

test('the cards have not changed since: if one has, run prove-answers on it', SLOW, () => {
    const changed = stored.filter(({ id, arrival, answers }) => {
        if (!cardById.has(id)) return true;
        const [card, index] = exerciseOf(id, arrival);
        const setup = defenceSetupOf(card, index);
        return fingerprintOf(setup, everyStoneOf(card, setup)) !== answers.setup;
    });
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
    const failing: string[] = [];
    for (const { id, arrival, answers } of stored) {
        const { region, goal } = defenceSetupOf(...exerciseOf(id, arrival));
        for (const [position, { wins: [wins], cuts = [] }] of Object.entries(answers.positions)) for (const { after, ...cut } of cuts) for (const i of after) {
            const s = withStone(Uint8Array.from(position, Number), i, RED);
            if (wins.includes(i) || !cutHolds(region, goal, s, cut)) failing.push(`${id} ${arrival} ${position} ${i}`);
        }
    }
    expect(failing).toEqual([]);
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
