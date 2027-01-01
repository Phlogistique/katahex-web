import { readdirSync } from 'fs';
import { expect, test } from 'vitest';
import { type Card, CARDS, problemById } from './cards.js';
import catalogue from './data/catalogue.json';
import kills from './data/kills.json';
import offline from './data/proved-offline.json';
import proved from './data/proved.json';
import seeAlso from './data/see-also.json';
import { CardEngine, setupOf } from './engine.js';
import { BLUE, emptyCells, RED, withStone } from './solver.js';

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

test('every diagram sets up', () => {
    for (const card of problemById.values()) expect(() => setupOf(card), card.id).not.toThrow();
});

test('every proven template has a proof, and every proof a template', () => {
    const proofs = idsIn('proofs');
    expect([...proved, ...offline].filter(id => !proofs.includes(id))).toEqual([]);
    expect(unknown(proofs)).toEqual([]);
});

test('Red wins every puzzle', () => {
    const wins = (card: Card) => {
        const engine = new CardEngine(card, []);
        const { start } = engine.setup;
        return emptyCells(start).some(cell => engine.redWins(withStone(start, cell, RED), BLUE));
    };
    expect(CARDS.filter(card => card.kind === 'puzzle' && !wins(card)).map(card => card.id)).toEqual([]);
}, 300_000);

test('generated data names known cards', () => {
    expect(unknown(Object.keys(kills))).toEqual([]);
    expect(unknown(Object.entries(seeAlso as Record<string, string[]>).flat(2).filter(id => id !== 'fork'))).toEqual([]);
    expect(unknown(idsIn('explained'))).toEqual([]);
});
