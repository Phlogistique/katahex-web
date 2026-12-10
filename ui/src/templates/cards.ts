/*
 * What the trainer teaches, in the order it introduces it. A card is introduced once its
 * prerequisites have been, and from then on its patterns count as known: a defence line ends as
 * soon as Red is connected by known templates.
 *
 * Diagrams are HexWiki's <hexboard> attributes, copied from the page in `source`. Red connects to
 * the bottom edge.
 *
 *   template  Blue moves first and Red stays connected: draw it, then defend it.
 *   pivot     Red connects stone A, or plays B and connects B: defend it.
 *   escape    A ladder arrives at the + cells, Blue to move: defend the ladder stone's connection.
 *   puzzle    Red to move connects the stone marked with an arrow.
 *   sequence  Play Red's numbered moves; Blue's are played for you.
 *   carrier   Paint the space a pattern needs around its stones (ladder escapes, switchbacks...).
 *   cells     Find the marked cells (dead, captured...).
 *
 * The cards are made from the catalogue (data/catalogue.json), by `cardOf`.
 */

import catalogue from './data/catalogue.json';
import offlineIds from './data/proved-offline.json';
import kills from './data/kills.json';
import provenIds from './data/proved.json';
import { type Hex, hexKey } from './geometry.js';
import { bothLadders, laddersOf, positionFromHexboard } from './template.js';

export type CardKind = 'template' | 'pivot' | 'escape' | 'puzzle' | 'sequence' | 'carrier' | 'cells';

export interface Card {
    id: string;
    name: string;
    category: string;
    kind: CardKind;
    hexboard: string;
    source: string;
    prerequisites: string[];
    note?: string;
    /** A pivot or escape whose diagram marks the space it needs: the player also paints that space. */
    space?: boolean;
}

export interface Entry {
    id: string;
    name: string;
    category: string;
    source: string;
    hexboard: Record<string, string>;
    meaning: string;
    prerequisites: string[];
    /** Why we think the entry is wrong, if we do. */
    suspect?: string;
    /** An exercise chosen by hand, given whatever the proofs say. */
    exercise?: CardKind;
}

/** The catalogue's categories the trainer has exercises for, in the order it teaches them. */
const CATEGORIES: Record<string, string> = {
    'edge-templates': 'Edge templates',
    'interior-templates': 'Interior templates',
    'inferior-cells': 'Inferior cells',
    'ladder-creation-templates': 'Ladder creation templates',
    'ladder-escape-templates': 'Ladder escapes',
    'pivoting-templates': 'Pivoting templates',
    'switchbacks': 'Switchbacks',
    'foldbacks': 'Foldbacks',
};

/** Patterns whose point is the space a ladder needs: the player learns their carrier. */
const SPACES = new Set(['ladder-creation-templates', 'ladder-escape-templates', 'switchbacks', 'foldbacks']);

/**
 * The card a catalogue entry makes, or null if the trainer has no exercise for it. A template
 * is defended only if the solver proves it within its budget (`proven`); unproven entries get no
 * card.
 */
export const cardOf = (entry: Entry, proven: (id: string) => boolean): Card | null => {
    const category = CATEGORIES[entry.category];
    if (!category) return null;
    const contents = entry.hexboard.contents ?? '';
    const marked = /\*:/.test(contents);
    const region = entry.hexboard.visible !== undefined;
    const pivot = /\bA:/.test(contents) && /\bB:/.test(contents) && proven(entry.id);
    let kind: CardKind | null;
    if (entry.exercise) kind = entry.exercise;
    // Nothing checks a numbered line.
    else if (/(?:^|\s)\d+:/.test(contents)) kind = null;
    else if (entry.category === 'ladder-escape-templates' && proven(entry.id)) kind = 'escape';
    else if (entry.category === 'inferior-cells') kind = (marked || /S red/.test(contents)) && proven(entry.id) ? 'cells' : null;
    else if (entry.category === 'ladder-creation-templates') kind = proven(entry.id) ? 'template' : null;
    else if (SPACES.has(entry.category) || entry.category === 'pivoting-templates') kind = pivot ? 'pivot' : null;
    // A whole board, with Red to move: the solver knows no edge but the bottom one.
    else if (!/^(bottom|none)$/.test(entry.hexboard.edges ?? 'all')) kind = null;
    else kind = proven(entry.id) ? 'template' : null;
    if (!kind) return null;
    const hexboard = hexboardOf(entry);
    return {
        id: entry.id,
        name: entry.name,
        category,
        kind,
        hexboard,
        source: entry.source,
        prerequisites: entry.prerequisites,
        note: entry.meaning,
        space: (kind === 'pivot' || kind === 'escape') && SPACES.has(entry.category) && region,
    };
};

/** An entry's diagram as the attributes of a <hexboard> tag. */
export const hexboardOf = (entry: Entry) => Object.entries(entry.hexboard).map(([key, value]) => `${key}="${value}"`).join(' ');

/** Which red stones a template's defence must connect, as the trainer judges it. */
export const goalText = (hexboard: string): string => {
    const position = positionFromHexboard(hexboard);
    const { red, up, down, terminals, edge, labels } = position;
    const named = (stones: Hex[], last = false) => {
        const glyphs = [...new Set(stones.map(h => labels.get(hexKey(h))))].join(' or ');
        return stones.length > 1 ? `the stones marked ${glyphs}, joined outside the diagram${last ? '' : ','}` : `the stone marked ${glyphs}`;
    };
    const arrows = red.length > 1 && terminals.length < red.length || up.length > 1 || down.length > 0;
    const keep = arrows && terminals.length < red.length ? '; keep the other red stones connected too if you can' : '';
    const stones = arrows ? named(up) : red.length === 1 ? 'the red stone' : 'every red stone';
    const ladders = laddersOf(position).length;
    if (ladders) {
        return `Connect ${stones} to the edge, or get a ladder along the arrowed cells: a red stone there, joined to ${terminals.length > 1 ? 'them' : 'it'}, that Blue must answer.`
            + (bothLadders(position) ? ' Red gets both ladders: one, and the other too or one move away from it.'
                : ladders > 1 ? ' Red picks the side: each side is a separate exercise.' : '');
    }
    if (edge) return `Connect ${stones} to the edge${keep}.`;
    return up.length && down.length ? `Connect ${named(up)} to ${named(down, true)}${keep}.` : 'Connect all the red stones to each other.';
};

/** The catalogue entries the solver proves within the trainer's budget (ladder escapes: at every row they stop). */
export const PROVEN = new Set<string>(provenIds);
/** Catalogue templates and pivots the solver proves only with a larger budget: lemmas, but no defence exercise. */
export const PROVEN_OFFLINE = new Set<string>(offlineIds);

const fromCatalogue = (): Card[] => {
    const cards = (catalogue as Entry[])
        .map(entry => cardOf(entry, id => PROVEN.has(id) || id in kills))
        .filter((card): card is Card => card !== null);
    const ids = new Set(cards.map(card => card.id));
    const ziggurat = cards.find(card => card.id === 'ziggurat')!;
    return cards.map(card => {
        const prerequisites = card.prerequisites.filter(id => ids.has(id));
        const first = prerequisites.length || !AFTER_ZIGGURAT.includes(card.category) || ziggurat.prerequisites.includes(card.id);
        return { ...card, prerequisites: first ? prerequisites : ['ziggurat'] };
    });
};

/** Categories whose cards with no prerequisites come after the ziggurat, not on the first day, unless the ziggurat needs them. */
const AFTER_ZIGGURAT = ['Edge templates', 'Ladder creation templates', 'Ladder escapes', 'Pivoting templates'];

/** Ladders come after the rest, then the patterns built on them. */
const LATER = ['Ladder creation templates', 'Ladder escapes', 'Pivoting templates', 'Switchbacks', 'Foldbacks'];

/** Each card after its prerequisites, otherwise in the order above. */
const ordered = (cards: Card[]): Card[] => {
    const stage = (card: Card) => LATER.indexOf(card.category) + 1;
    const byId = new Map(cards.map(card => [card.id, card]));
    const result: Card[] = [];
    const placed = new Set<string>();
    const place = (card: Card) => {
        if (placed.has(card.id)) return;
        placed.add(card.id);
        card.prerequisites.forEach(id => byId.has(id) && place(byId.get(id)!));
        result.push(card);
    };
    [...cards].sort((a, b) => stage(a) - stage(b)).forEach(place);
    return result;
};

export const CARDS: Card[] = ordered(fromCatalogue().map(card => card.kind === 'template'
    ? { ...card, note: [goalText(card.hexboard), card.note].filter(Boolean).join(' ') }
    : card));

/** The categories, in the order the trainer teaches them. */
export const CATEGORY_ORDER = Object.values(CATEGORIES);

export const cardById = new Map(CARDS.map(card => [card.id, card]));

/** Unproven ladder escapes: no card, but the prover still tries them. */
export const SILENT_ESCAPES: Card[] = (catalogue as Entry[])
    .filter(entry => entry.category === 'ladder-escape-templates' && !cardById.has(entry.id))
    .map(entry => ({ id: entry.id, name: entry.name, category: CATEGORIES[entry.category], kind: 'carrier', hexboard: hexboardOf(entry), source: entry.source, prerequisites: [] }));

/** Every card, and the silent escapes, by id, catalogue templates and pivots as such even if unproven: for the solver and the scripts that prove and check templates. */
export const problemById = new Map([
    ...(catalogue as Entry[]).map(entry => cardOf(entry, () => true)).filter((card): card is Card => card !== null),
    ...SILENT_ESCAPES,
].map(card => [card.id, card]));
