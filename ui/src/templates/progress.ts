/* The player's progress, in localStorage and in the file it is exported to. */
import type { Fluency } from './fluency.js';
import type { ItemState } from './srs.js';

/** The localStorage key of each part. */
export const STORED = { items: 'hex-templates-srs', fluency: 'hex-templates-fluency', introduced: 'hex-templates-introduced' };

export interface Progress {
    items: Record<string, ItemState>;
    fluency: Record<string, Fluency>;
    introduced: string[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isRecordOf = (value: unknown, is: (value: unknown) => boolean) => isObject(value) && Object.values(value).every(is);
const isItem = (value: unknown) => isObject(value) && ['easiness', 'intervalDays', 'due'].every(key => typeof value[key] === 'number');
const isFluency = (value: unknown) => isObject(value) && typeof value.count === 'number' && (value.item === undefined || isItem(value.item));

/** The progress a file holds, or null if it is not an export. */
export const parseProgress = (text: string): Progress | null => {
    let file: unknown;
    try {
        file = JSON.parse(text);
    } catch {
        return null;
    }
    if (!isObject(file)) return null;
    const { items, fluency, introduced } = file;
    return isRecordOf(items, isItem) && isRecordOf(fluency, isFluency) && Array.isArray(introduced) && introduced.every(id => typeof id === 'string')
        ? { items, fluency, introduced } as Progress : null;
};
