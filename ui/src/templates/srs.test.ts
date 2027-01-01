import { describe, expect, test } from 'vitest';
import { afterLearning, defenceGrade, gradeOf, type ItemState, review } from './srs.js';

const DAY = 24 * 3600 * 1000;

describe('review', () => {
    test('intervals are 1 day, 6 days, then times the easiness', () => {
        let item: ItemState | undefined;
        const intervals = [];
        for (let i = 0; i < 4; i++) {
            item = review(item, 5, item?.due ?? 0);
            intervals.push(item.intervalDays);
        }
        expect(intervals).toEqual([1, 6, 17, 49]);
        expect(item!.due).toBe((1 + 6 + 17 + 49) * DAY);
    });

    test('a pass before the due date gets credit for the part of the interval waited', () => {
        const item: ItemState = { easiness: 2.5, intervalDays: 10, due: 10 * DAY, lastGrade: 4 };
        expect(review(item, 5, 0)).toEqual({ ...item, lastGrade: 5 });
        expect(review(item, 4, 5 * DAY)).toEqual({ ...item, intervalDays: 17.5, due: 22.5 * DAY });
        expect(review(item, 5, 5 * DAY).easiness).toBeCloseTo(2.55);
        expect(review(item, 4, 10 * DAY).intervalDays).toBe(25);
        expect(review(item, 4, 20 * DAY).intervalDays).toBe(25);
    });

    test('easiness never goes under 1.3', () => {
        let item = review(undefined, 3, 0);
        for (let i = 0; i < 20; i++) item = review(item, 3, item.due);
        expect(item.easiness).toBe(1.3);
    });

    test('a grade under 3 starts the item over, due in ten minutes', () => {
        const learnt = review(undefined, 5, 0);
        const failed = review(learnt, 2, 1000);
        expect(failed).toMatchObject({ intervalDays: 0, due: 1000 + 10 * 60 * 1000, lastGrade: 2 });
        expect(review(failed, 4, 0).intervalDays).toBe(1);
    });
});

test('gradeOf', () => {
    expect(gradeOf(2, 0, 2)).toBe(1);
    expect(gradeOf(1, 0, 2)).toBe(2);
    expect(gradeOf(0, 2, 2)).toBe(5);
    expect(gradeOf(0, 8, 2)).toBe(4);
    expect(gradeOf(0, 9, 2)).toBe(3);
});

test('a wasteful answer caps a defence at 3', () => {
    expect(defenceGrade(0, 1, false)).toBe(5);
    expect(defenceGrade(0, 1, true)).toBe(3);
    expect(defenceGrade(1, 1, true)).toBe(2);
});

describe('afterLearning', () => {
    const item: ItemState = { easiness: 2.5, intervalDays: 0, due: 0, lastGrade: 0 };
    const items = { 'bridge/0': item, 'bridge/1': item, 'ziggurat/0': item };

    test('passing a defence introduces the card', () => {
        const after = afterLearning(new Set(['ziggurat']), items, 'bridge', 3, true, true);
        expect(after).toEqual({ introduced: new Set(['ziggurat', 'bridge']), items, sentBack: false });
    });

    test('passing another exercise introduces only a card without defences', () => {
        const introduced = new Set(['ziggurat']);
        expect(afterLearning(introduced, items, 'bridge', 5, false, true)).toEqual({ introduced, items, sentBack: false });
        expect(afterLearning(introduced, items, 'bridge', 5, false, false).introduced).toEqual(new Set(['ziggurat', 'bridge']));
    });

    test('failing sends the card back and forgets its items', () => {
        const after = afterLearning(new Set(['bridge', 'ziggurat']), items, 'bridge', 2, true, true);
        expect(after).toEqual({ introduced: new Set(['ziggurat']), items: { 'ziggurat/0': item }, sentBack: true });
    });
});
