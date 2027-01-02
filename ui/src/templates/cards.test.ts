import { readdirSync } from 'fs';
import { expect, test } from 'vitest';
import { type Card, cardById, CARDS, type Entry, problemById, wantsCard } from './cards.js';
import catalogue from './data/catalogue.json';
import kills from './data/kills.json';
import offline from './data/proved-offline.json';
import proved from './data/proved.json';
import seeAlso from './data/see-also.json';
import { CardEngine, setupOf } from './engine.js';
import { hexKey } from './geometry.js';
import { killerOf } from './kill.js';
import { BLUE, emptyCells, RED, withStone } from './solver.js';
import { hexOf, positionOf } from './template.js';

const idsIn = (dir: string) => readdirSync(new URL(`./data/${dir}`, import.meta.url)).map(file => file.replace(/\.json$/, ''));
const duplicates = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);
const unknown = (ids: string[]) => ids.filter(id => !problemById.has(id));

test('ids are unique', () => {
    expect(duplicates((catalogue as { id: string }[]).map(entry => entry.id))).toEqual([]);
    expect(duplicates(CARDS.map(card => card.id))).toEqual([]);
});

test('every card comes after its prerequisites', () => {
    const order = new Map(CARDS.map((card, i) => [card.id, i]));
    const wrong = CARDS.flatMap(card => card.prerequisites.filter(id => !(order.get(id)! < order.get(card.id)!)).map(id => `${card.id} needs ${id}`));
    expect(wrong).toEqual([]);
});

test('every card has a text for its introduction', () => {
    expect(CARDS.filter(card => !card.note).map(card => card.id)).toEqual([]);
});

test('every card that drills another entry exists', () => {
    expect((catalogue as Entry[]).filter(entry => entry.drilledBy && !cardById.has(entry.drilledBy)).map(entry => entry.id)).toEqual([]);
});

test('every diagram sets up', () => {
    for (const card of problemById.values()) expect(() => setupOf(card), card.id).not.toThrow();
});

test('the → cells of a ladder escape are those of its claim, where the player marks them', () => {
    const marked = (card: Card) => [...positionOf(card).labels].filter(([, label]) => label === '→').map(([k]) => k).sort();
    for (const card of CARDS) for (const claim of card.claims) if ('escape' in claim) {
        expect(marked(card), card.id).toEqual(claim.escape.map(name => hexKey(hexOf(positionOf(card), name))).sort());
    }
});

test('every proven template has a proof, and every proof a template', () => {
    const proofs = idsIn('proofs');
    expect([...proved, ...offline].filter(id => !proofs.includes(id))).toEqual([]);
    expect(unknown(proofs)).toEqual([]);
});

test('Red wins every puzzle', () => {
    const wins = (card: Card, arrival: number) => {
        const engine = new CardEngine(card, [], { arrival });
        return engine.redWins(engine.setup.start, RED);
    };
    expect(CARDS.filter(card => card.kind === 'puzzle' && !card.claims.every((_, k) => wins(card, k))).map(card => card.id)).toEqual([]);
}, 120_000);

test('past a blue stone, a ladder jumps as its card says', () => {
    const card = cardById.get('ladder-past-a-blue-stone')!;
    const jumps = card.claims.map((_, arrival) => {
        const engine = new CardEngine(card, [], { arrival });
        const { region, position, start } = engine.setup;
        return ['c3', 'd2', 'd3', 'e3'].filter(name => engine.redWins(withStone(start, region.at(hexOf(position, name))!, RED), BLUE));
    });
    expect(jumps).toEqual([['d3'], ['d3'], ['d2', 'd3'], ['e3']]);
}, 30_000);

test('past a blue stone, a ladder that jumps on the 2nd row needs every cell its card draws', () => {
    const card = cardById.get('ladder-past-a-blue-stone')!, jumps = ['d3', 'd3', 'd3', 'e3'];
    const cells = card.claims.map((_, arrival) => {
        const engine = new CardEngine(card, [], { arrival });
        const { start, region, position } = engine.setup;
        const jump = withStone(start, region.at(hexOf(position, jumps[arrival]))!, RED);
        expect(emptyCells(jump).filter(i => engine.redWins(withStone(jump, i, BLUE), BLUE) !== false)).toEqual([]);
        return emptyCells(start).length;
    });
    expect(cells).toEqual([13, 17, 21, 7]);
}, 120_000);

test('the cells of an entry without a kill exercise are dead, or captured for the domination examples and the entries without a card', () => {
    const captured = new Set((catalogue as Entry[]).filter(entry => !wantsCard(entry) || entry.id.startsWith('domination-example')).map(entry => entry.id));
    const unproven = [...problemById.values()].filter(card => ['Inferior cells', 'Bolstered templates'].includes(card.category) && !(card.id in kills)).filter(card => {
        const killer = killerOf(card, setupOf(card));
        return captured.has(card.id) ? !killer.proof() : !killer.isDead();
    });
    expect(unproven.map(card => card.id)).toEqual([]);
});

test('each of the mutually dominating moves captures the other two', () => {
    const card = cardById.get('mutual-domination')!;
    const moves = ['c3', 'd3', 'c4'];
    for (const a of moves) {
        const find = moves.filter(other => other !== a);
        const other = { ...card, hexboard: card.hexboard.replace(/A:.*(?=")/, `A:${a}`), claims: [{ find }] };
        expect(killerOf(other, setupOf(other)).proof(), a).not.toBeNull();
    }
});

test('generated data names known cards', () => {
    expect(unknown(Object.keys(kills))).toEqual([]);
    expect(unknown(Object.entries(seeAlso as Record<string, string[]>).flat(2).filter(id => id !== 'fork'))).toEqual([]);
    expect(unknown(idsIn('explained'))).toEqual([]);
});
