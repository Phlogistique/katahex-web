/* The stored answers to the first positions (data/answers.json) are about the cards as they are now. */
import { expect, test } from 'vitest';
import { cardById } from './cards.js';
import answers from './data/answers.json';
import { type Answers, CardEngine, defenceSetupOf } from './engine.js';
import { BLUE } from './solver.js';

const stored = Object.entries(answers as Answers).flatMap(([id, arrivals]) =>
    Object.entries(arrivals).map(([arrival, positions]) => ({ card: cardById.get(id)!, arrival: Number(arrival), positions })));

test('each position is the card\'s first, or one Blue stone later', () => {
    for (const { card, arrival, positions } of stored) {
        const { start } = defenceSetupOf(card, arrival);
        for (const position of Object.keys(positions)) {
            expect(position.length, card.id).toBe(start.length);
            const played = [...start.keys()].filter(i => Number(position[i]) !== start[i]);
            expect(played.length, `${card.id} ${position}`).toBe(card.kind === 'puzzle' ? 0 : 1);
            for (const i of played) expect(Number(position[i])).toBe(BLUE);
        }
    }
});

test('the engine gives the stored answers without a search', { timeout: 60000 }, () => {
    for (const { card, arrival, positions } of stored.filter(({ card }) => ['toms-move', 'edge-template-v2g'].includes(card.id))) {
        const engine = new CardEngine(card, [], { arrival });
        engine.useAnswers(positions);
        for (const [position, [wins, all]] of Object.entries(positions)) {
            const state = Uint8Array.from(position, Number);
            expect(engine.redAnswers(state), card.id).toEqual({ wins, unknown: [] });
            if (all && !all.includes(wins[0])) expect(engine.betterAnswers(state, wins[0]), card.id).toEqual(all);
        }
        expect(engine.full.nodes + (engine.allStones?.nodes ?? 0), card.id).toBe(0);
    }
});
