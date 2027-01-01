/* The file the player's progress is exported to: what localStorage holds of it, by key. */
import type { Fluency } from './fluency.js';
import type { ItemState } from './srs.js';

export interface Progress {
    'hex-templates-srs': Record<string, ItemState>;
    'hex-templates-fluency': Record<string, Fluency>;
    'hex-templates-introduced': string[];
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
    const { 'hex-templates-srs': items, 'hex-templates-fluency': fluency, 'hex-templates-introduced': introduced } = file;
    return isRecordOf(items, isItem) && isRecordOf(fluency, isFluency) && Array.isArray(introduced) && introduced.every(id => typeof id === 'string')
        ? { 'hex-templates-srs': items, 'hex-templates-fluency': fluency, 'hex-templates-introduced': introduced } as Progress : null;
};
