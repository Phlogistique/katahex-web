import { expect, test } from 'vitest';
import { parseProgress } from './progress.js';

test('parseProgress takes an export and nothing else', () => {
    const item = { easiness: 2.5, intervalDays: 1, due: 0, lastGrade: 5 };
    const progress = { 'hex-templates-srs': { 'bridge/draw': item }, 'hex-templates-fluency': { direct: { count: 10, item } }, 'hex-templates-introduced': ['bridge'] };
    expect(parseProgress(JSON.stringify(progress))).toEqual(progress);
    for (const text of ['', '[]', '{}', 'null', JSON.stringify({ ...progress, 'hex-templates-srs': { 'bridge/draw': { ...item, due: null } } })]) {
        expect(parseProgress(text)).toBeNull();
    }
});
