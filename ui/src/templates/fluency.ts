/*
 * How fluently the player uses each pattern inside other templates: a pattern ("direct" for a
 * stone touching what it joins) is practised by an answer that connects Red at once by adding
 * links of fluent patterns and of that one. After `FLUENT_AFTER` such answers the pattern is
 * fluent, and Blue stops playing where Red's answer adds only fluent links, except once in a
 * while, as a spaced repetition review.
 */
import { type Grade, type ItemState, review } from './srs.js';

export interface Fluency {
    /** Answers that practised the pattern. */
    count: number;
    /** Once fluent: its review, due when Blue should play one move whose answer needs it again. */
    item?: ItemState;
}

export const FLUENT_AFTER = 10;
/** Where the count starts again when the player misses a pattern. */
const AFTER_MISS = 5;
const STORAGE = 'hex-templates-fluency';

export const loadFluency = (): Record<string, Fluency> => {
    try {
        return JSON.parse(localStorage.getItem(STORAGE) ?? '{}');
    } catch {
        return {};
    }
};

export const saveFluency = (fluency: Record<string, Fluency>) => localStorage.setItem(STORAGE, JSON.stringify(fluency));

/** The patterns fluent and not due for review: Blue does not play where Red's answer adds only these. */
export const fluentNow = (fluency: Record<string, Fluency>, now = Date.now()) =>
    Object.keys(fluency).filter(id => fluency[id].item && fluency[id].item!.due > now);

/** An answer practised `id`: one more, or, if it is fluent, a review graded `grade`. */
export const practise = (fluency: Record<string, Fluency>, id: string, grade: Grade): Record<string, Fluency> => {
    const { count, item } = fluency[id] ?? { count: 0 };
    const next = count + 1;
    return { ...fluency, [id]: { count: next, item: item || next >= FLUENT_AFTER ? review(item, grade) : undefined } };
};

/** The player missed an answer that needed these patterns: they stop being fluent. */
export const miss = (fluency: Record<string, Fluency>, ids: string[]): Record<string, Fluency> =>
    ({ ...fluency, ...Object.fromEntries(ids.map(id => [id, { count: Math.min(fluency[id]?.count ?? 0, AFTER_MISS) }])) });
