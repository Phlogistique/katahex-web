import { problemById } from './cards.js';

/** The colours of a proof's links, or of its threats. */
export const COLOURS = ['#7fc97f', '#beaed4', '#fdc086', '#80b1d3', '#f0a3c8', '#bfe0a0'];

/** A link's pattern as the proofs name it. */
export const nameOf = (pattern: string) => pattern === 'double' ? 'two common empty neighbours'
    : pattern === 'or' ? 'Red moves that each connect, through cells that do not all overlap'
    : pattern === 'ladder' ? 'a ladder' : problemById.get(pattern)?.name ?? pattern;
