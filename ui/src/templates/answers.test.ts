/* The stored answers to the first positions (data/answers/) are about the cards as they are now. */
import { expect, test } from 'vitest';
import { cardById } from './cards.js';
import { type Answers, CardEngine } from './engine.js';
import { BLUE, withStone } from './solver.js';

const stored = Object.entries(import.meta.glob<Answers>('./data/answers/*.json', { import: 'default', eager: true })).flatMap(([file, arrivals]) =>
    Object.entries(arrivals).map(([arrival, answers]) => ({ id: file.slice('./data/answers/'.length, -'.json'.length), arrival: Number(arrival), answers })));
const SLOW = { timeout: 60000 };

test('the cards have not changed since: if one has, run prove-answers on it', SLOW, () => {
    const changed = stored.filter(({ id, arrival, answers }) =>
        !cardById.has(id) || new CardEngine(cardById.get(id)!, [], { arrival }).fingerprint !== answers.setup);
    expect(changed.map(({ id }) => id)).toEqual([]);
});

test.each(['toms-move', 'edge-template-v2g'])('the engine gives the stored answers of %s without a search', SLOW, id => {
    for (const { arrival, answers } of stored.filter(card => card.id === id)) {
        const engine = new CardEngine(cardById.get(id)!, [], { arrival });
        engine.useAnswers(answers);
        for (const [position, [wins, all]] of Object.entries(answers.positions)) {
            const state = Uint8Array.from(position, Number);
            expect(engine.redAnswers(state)).toEqual({ wins, unknown: [] });
            if (all && !all.includes(wins[0])) expect(engine.betterAnswers(state, wins[0])).toEqual(all);
        }
        expect(engine.full.nodes + (engine.allStones?.nodes ?? 0)).toBe(0);
    }
});

test('answers stored before a card changed are not used', () => {
    const engine = new CardEngine(cardById.get('ziggurat')!, []);
    const state = withStone(engine.setup.start, engine.intrusions()[0], BLUE);
    engine.useAnswers({ setup: 'older', positions: { [state.join('')]: [[]] } });
    expect(engine.redAnswers(state).wins).not.toEqual([]);
});
