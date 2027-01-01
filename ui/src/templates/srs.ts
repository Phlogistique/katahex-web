/*
 * Spaced repetition, SuperMemo 2: each item has an easiness factor and an interval, and a review
 * graded 0 to 5 sets the next one. A grade under 3 starts the item over, due again in ten minutes.
 * On a pass before the due date, both change in proportion to the part of the interval waited.
 *
 * Grades come from what the player did, not from a button: a mistake is a 1 (2 if it was the
 * only one), and a clean answer is a 5, 4 or 3 depending on how long the player took.
 */

export interface ItemState {
    easiness: number;
    /** 0 for an item to start over; can be fractional. */
    intervalDays: number;
    due: number;
    /** None for an exercise not done yet. */
    lastGrade?: number;
}

export type Grade = 0 | 1 | 2 | 3 | 4 | 5;

const DAY = 24 * 3600 * 1000;
const RELEARN_DELAY = 10 * 60 * 1000;

/** An exercise not done yet, due now. */
export const newItem = (now = Date.now()): ItemState => ({ easiness: 2.5, intervalDays: 0, due: now });

export const review = (item: ItemState | undefined, grade: Grade, now = Date.now()): ItemState => {
    const previous = item ?? newItem(now);
    const easiness = Math.max(1.3, previous.easiness + 0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02));
    if (grade < 3) return { easiness, intervalDays: 0, due: now + RELEARN_DELAY, lastGrade: grade };
    const interval = previous.intervalDays;
    const onTime = interval === 0 ? 1 : Math.max(6, Math.round(interval * easiness));
    const waited = interval - (previous.due - now) / DAY;
    const credit = interval === 0 ? 1 : Math.min(1, Math.max(0, waited / interval));
    const intervalDays = interval + (onTime - interval) * credit;
    return {
        easiness: previous.easiness + (easiness - previous.easiness) * credit,
        intervalDays,
        due: now + intervalDays * DAY,
        lastGrade: grade,
    };
};

/**
 * A grade from the mistakes made and the seconds a correct answer took, against the seconds an
 * answer that comes at once would take.
 */
export const gradeOf = (mistakes: number, seconds: number, fastSeconds: number): Grade => {
    if (mistakes > 1) return 1;
    if (mistakes === 1) return 2;
    if (seconds <= fastSeconds) return 5;
    if (seconds <= 4 * fastSeconds) return 4;
    return 3;
};

/** A defence's grade; an answer that gave up stones for nothing makes it hard at best. */
export const defenceGrade = (mistakes: number, seconds: number, wasteful: boolean) =>
    Math.min(gradeOf(mistakes, seconds, 2), wasteful ? 3 : 5) as Grade;

/**
 * After an exercise of the card a session introduces: the card counts as introduced once the
 * player passes one of its defences, or any exercise if it has no defence. Failing an exercise
 * sends the card back among the cards to learn, without its items.
 */
export const afterLearning = (introduced: Set<string>, items: Record<string, ItemState>, id: string, grade: Grade, isDefence: boolean, hasDefences: boolean) => {
    const others = [...introduced].filter(other => other !== id);
    if (grade >= 3) return { introduced: isDefence || !hasDefences ? new Set([...others, id]) : introduced, items, sentBack: false };
    const kept = Object.fromEntries(Object.entries(items).filter(([item]) => !item.startsWith(`${id}/`)));
    return { introduced: new Set(others), items: kept, sentBack: true };
};
