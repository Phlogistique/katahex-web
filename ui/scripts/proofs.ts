/**
 * The stored proofs (see prove-catalogue.ts): one file per template, since all of them in one file
 * would pass GitHub's 100 MB limit. Paths are relative to ui/.
 */
import { existsSync, readdirSync, readFileSync } from 'fs';
import { problemById } from '../src/templates/cards.js';
import { lemmaOf, type TemplateProofs } from '../src/templates/engine.js';

export const PROOFS = 'src/templates/data/proofs';

/** Every stored record, in catalogue order. */
export const readProofs = (): Record<string, TemplateProofs> => {
    const stored = new Set(existsSync(PROOFS) ? readdirSync(PROOFS).map(file => file.replace(/\.json$/, '')) : []);
    return Object.fromEntries([...problemById.keys()].filter(id => stored.has(id))
        .map(id => [id, JSON.parse(readFileSync(`${PROOFS}/${id}.json`, 'utf8')) as TemplateProofs]));
};

/** From `--shard=k/n`: this run takes only the k-th, the (k + n)-th... template, k counting from 1. */
export const shard = process.argv.find(arg => arg.startsWith('--shard='))?.slice('--shard='.length).split('/').map(Number);
if (shard && !(shard[0] >= 1 && shard[0] <= shard[1])) throw new Error('--shard takes k/n, with k from 1 to n');
export const inShard = (_: unknown, i: number) => !shard || i % shard[1] === shard[0] - 1;

/** The templates a record's proofs rely on, as patterns for the solver. */
export const libraryOf = (record: TemplateProofs) => record.library.map(id => lemmaOf(problemById.get(id)!)!);
