/*
 * Spaced repetition, SuperMemo 2: each item has an easiness factor and an interval, and a review
 * graded 0 to 5 sets the next one. A grade under 3 starts the item over, due again in ten minutes.
 *
 * Grades come from what the player did, not from a button: a mistake is a 1 (2 if it was the
 * only one), and a clean answer is a 5, 4 or 3 depending on how long the player took.
 */

export interface ItemState {
    easiness: number;
    /** Successful reviews in a row. */
    repetitions: number;
    intervalDays: number;
    due: number;
    lastGrade: number;
}

export type Grade = 0 | 1 | 2 | 3 | 4 | 5;

const DAY = 24 * 3600 * 1000;
const RELEARN_DELAY = 10 * 60 * 1000;

export const review = (item: ItemState | undefined, grade: Grade, now = Date.now()): ItemState => {
    const previous = item ?? { easiness: 2.5, repetitions: 0, intervalDays: 0, due: now, lastGrade: 0 };
    const easiness = Math.max(1.3, previous.easiness + 0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02));
    if (grade < 3) {
        return { easiness, repetitions: 0, intervalDays: 0, due: now + RELEARN_DELAY, lastGrade: grade };
    }
    const repetitions = previous.repetitions + 1;
    const intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(previous.intervalDays * easiness);
    return { easiness, repetitions, intervalDays, due: now + intervalDays * DAY, lastGrade: grade };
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
 * player passes one of its exercises, and failing one sends it back among the cards to learn,
 * without its items.
 */
export const afterLearning = (introduced: Set<string>, items: Record<string, ItemState>, id: string, grade: Grade) => {
    const others = [...introduced].filter(other => other !== id);
    if (grade >= 3) return { introduced: new Set([...others, id]), items, sentBack: false };
    const kept = Object.fromEntries(Object.entries(items).filter(([item]) => !item.startsWith(`${id}/`)));
    return { introduced: new Set(others), items: kept, sentBack: true };
};

const STORAGE = 'hex-templates-srs';

export const loadItems = (): Record<string, ItemState> => {
    try {
        return JSON.parse(localStorage.getItem(STORAGE) ?? '{}');
    } catch {
        return {};
    }
};

export const saveItems = (items: Record<string, ItemState>) => localStorage.setItem(STORAGE, JSON.stringify(items));
