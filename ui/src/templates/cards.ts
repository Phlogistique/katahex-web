/*
 * What the trainer teaches, in the order it introduces it. A card is introduced once its
 * prerequisites have been, and from then on its patterns count as known: a defence line ends as
 * soon as Red is connected by known templates.
 *
 * Diagrams are HexWiki's <hexboard> attributes, copied from the page in `source`. Red connects to
 * the bottom edge. What an entry states is in its `claims` (see `Claim`), not in its diagram.
 *
 *   template  Blue moves first and Red stays connected: draw it, then defend it.
 *   pivot     Red connects a stone, or plays the pivot cell and connects it: defend it.
 *   escape    A ladder arrives at the + cells, Blue to move: defend the ladder stone's connection.
 *   puzzle    Red to move connects.
 *   sequence  Play Red's numbered moves; Blue's are played for you.
 *   carrier   Paint the space a pattern needs around its stones (ladders, ladder escapes, switchbacks...).
 *   cells     Find the marked cells (dead, captured...).
 *   run       Defend a ladder along red stones, a new one each time (see flanks.ts).
 *
 * The cards are made from the catalogue (data/catalogue.json), by `cardOf`.
 */

import catalogue from './data/catalogue.json';
import offlineIds from './data/proved-offline.json';
import kills from './data/kills.json';
import provenIds from './data/proved.json';
import { type Hex, hexKey } from './geometry.js';
import { positionOf } from './template.js';

export type CardKind = 'template' | 'pivot' | 'escape' | 'puzzle' | 'sequence' | 'carrier' | 'cells' | 'run';

export interface Card {
    id: string;
    name: string;
    category: string;
    kind: CardKind;
    hexboard: string;
    source: string;
    prerequisites: string[];
    note?: string;
    reason?: string;
    claims: Claim[];
    /** A pivot or escape whose diagram marks the space it needs: the player also paints that space. */
    space?: boolean;
}

/** Stones joined outside the diagram, by their cells' names ("b3"), or Red's edge. */
export type Group = string[] | 'edge';

/**
 * What an entry states, in its diagram's cell names. Blue moves first, unless `toMove` says Red.
 *
 *   connect  Red joins every group. With `pivot`, Red may instead play that cell and join it to
 *            the edge. With `ladders`, Red may instead get a ladder along the cells of one of
 *            them, or of both if there are two (see "Ladder creation templates" in README.md).
 *            Red stones in no group are helpers.
 *            `distances`: a foldback's full runs, by how many columns further left than in the
 *            diagram the ladder is (see `withFoldbackRun`).
 *   escape   These cells (edge first) are an escape's + cells: a ladder on the row of the top
 *            one, arriving from the left at any distance, connects (see ladders.ts). `grounded`:
 *            stones joined to the edge outside the diagram. `shift`: a 5th row escape proven by
 *            Selinger's theorem 11 with this shift. `switchback`: or Red turns the ladder back;
 *            the player meets ladders from 0 to this many columns before the + column.
 *   find     These cells are the answer of a cells card (dead, captured...). `space`: the other
 *            cells Red's answers need to kill Blue's stones there (see kill.ts).
 *
 * An entry with several claims states each of them on its own: Red picks which stone to connect,
 * or which side to get a ladder on.
 */
export type Claim =
    | { connect: Group[]; pivot?: string; ladders?: { arrow: '→' | '←'; cells: string[] }[]; distances?: number[]; toMove?: 'red' }
    | { escape: string[]; grounded?: string[]; shift?: number; switchback?: number }
    | { find: string[]; space?: string[] };

export interface Entry {
    id: string;
    name: string;
    category: string;
    source: string;
    hexboard: Record<string, string>;
    /** None if the trainer and the solver cannot use the entry. */
    claims?: Claim[];
    /** The exercise's instruction, the pattern's definition, or a fact that the diagram and the goal (`goalText`) do not show. */
    meaning?: string;
    /** For a cells card: why these cells are the answer, said after it. */
    reason?: string;
    prerequisites: string[];
    /** Why we think the entry is wrong, if we do. */
    suspect?: string;
    /** An exercise chosen by hand, given whatever the proofs say; null for none, as for a pattern too long to drill. */
    exercise?: CardKind | null;
    /** The card that drills the same thing: the entry gets no card of its own. */
    drilledBy?: string;
}

/** The catalogue's categories, in the order the lists show them. */
export const CATEGORIES: Record<string, string> = {
    'edge-templates': 'Edge templates',
    'interior-templates': 'Interior templates',
    'inferior-cells': 'Inferior cells',
    'bolstered-templates': 'Bolstered templates',
    'flank-templates': 'Flank templates',
    'ladders': 'Ladders',
    'ladder-creation-templates': 'Ladder creation templates',
    'ladder-escape-templates': 'Ladder escapes',
    'pivoting-templates': 'Pivoting templates',
    'switchbacks': 'Switchbacks',
    'foldbacks': 'Foldbacks',
};

/** Patterns whose point is the space a ladder needs: the player learns their carrier. */
const SPACES = new Set(['ladder-creation-templates', 'ladder-escape-templates', 'switchbacks', 'foldbacks']);

/** Whether an entry gets a card once its claim is proven. */
export const wantsCard = (entry: Entry) => !entry.drilledBy && entry.exercise !== null;

/**
 * The card a catalogue entry makes, or null if the trainer has no exercise for it. An entry gets
 * its card only if its claim is proven (`proven`: by the solver within its budget, or for cells,
 * by a kill strategy), unless it names its `exercise`.
 */
export const cardOf = (entry: Entry, proven: (id: string) => boolean): Card | null => {
    const claims = entry.claims ?? [];
    const [claim] = claims;
    const kind: CardKind | null = entry.exercise ?? (!claim ? null : 'find' in claim ? 'cells' : 'escape' in claim ? 'escape'
        : claim.toMove === 'red' ? 'puzzle' : claim.pivot ? 'pivot' : 'template');
    if (!kind || !entry.exercise && !proven(entry.id)) return null;
    return {
        id: entry.id,
        name: entry.name,
        category: CATEGORIES[entry.category],
        kind,
        hexboard: hexboardOf(entry),
        source: entry.source,
        prerequisites: entry.prerequisites,
        note: entry.meaning,
        reason: entry.reason,
        claims,
        space: (kind === 'pivot' || kind === 'escape') && SPACES.has(entry.category) && entry.hexboard.visible !== undefined,
    };
};

/** An entry's diagram as the attributes of a <hexboard> tag. */
export const hexboardOf = (entry: Entry) => Object.entries(entry.hexboard).map(([key, value]) => `${key}="${value}"`).join(' ');

/** What Red must do in a template, a pivot, a ladder escape or a run, for its claim `k`, as the trainer judges it. */
export const goalText = (card: Card, k = 0): string => {
    const claim = card.claims[k];
    if ('escape' in claim) {
        const row = ['2nd', '3rd', '4th', '5th'][claim.escape.length - 2];
        return `Connect a ${row} row ladder, arriving from the left at the + cells, to the edge.`
            + (claim.switchback !== undefined ? ' Or connect B to the edge with room for a ladder back to the left.' : '')
            + (claim.grounded ? ' The stone marked ↓ is already connected to the edge.' : '');
    }
    if ('connect' in claim && claim.pivot) {
        return 'Connect A to the edge, or play B and connect it.'
            + (card.category === CATEGORIES.switchbacks ? ' A is the end of a ladder coming from the left; from B, a ladder two rows higher runs back to the left.' : '');
    }
    const { red, joined, terminals, edge, labels, ladders } = positionOf(card, k);
    const named = (stones: Hex[], last = false) => {
        const glyphs = [...new Set(stones.map(h => labels.get(hexKey(h))))].join(' or ');
        return stones.length > 1 ? `at least one of the stones marked ${glyphs}, joined outside the diagram${last ? '' : ','}` : `the stone marked ${glyphs}`;
    };
    const helpers = red.length > terminals.length;
    const keep = helpers ? '; keep the other red stones connected too if you can' : '';
    const arrows = helpers || joined.some(group => group.length > 1);
    const stones = arrows ? named(joined[0]) : red.length === 1 ? 'the red stone' : 'every red stone';
    if (ladders.length) {
        return `Connect ${stones} to the edge, or get a ladder along the arrowed cells: a red stone there, joined to ${terminals.length > 1 ? 'them' : 'it'}, that Blue must answer.`
            + (ladders.length > 1 ? ' Red gets both ladders: one, and the other too or one move away from it.'
                : card.claims.length > 1 ? ' Red picks the side: each side is a separate exercise.' : '');
    }
    const other = card.claims.length > 1 ? ' Red may connect another stone instead: each is a separate exercise.' : '';
    if (edge) return `Connect ${stones} to the edge${keep}.${other}`;
    return arrows && joined.length > 1 ? `Connect ${named(joined[0])} to ${named(joined[1], true)}${keep}.` : 'Connect all the red stones to each other.';
};

/** What Red must do once an escape's ladder is on the board, where its + cells and B mean nothing any more. */
export const ladderGoal = ({ claims: [claim] }: Card, run = false): string => 'Connect the ladder to the edge.'
    + ('switchback' in claim && !run ? ' Or turn it back: connect a stone two rows higher to the edge, with room for a ladder from it to the left.' : '')
    + ('grounded' in claim ? ' The stone marked ↓ is already connected to the edge.' : '');

/** The catalogue entries the solver proves within the trainer's budget (ladder escapes: at every row they stop). */
export const PROVEN = new Set<string>(provenIds);
/** Catalogue templates and pivots the solver proves only with a larger budget: lemmas, but no defence exercise. */
export const PROVEN_OFFLINE = new Set<string>(offlineIds);

const fromCatalogue = (): Card[] => {
    const cards = (catalogue as Entry[])
        .filter(wantsCard)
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
const AFTER_ZIGGURAT = ['Edge templates', 'Ladders', 'Ladder creation templates', 'Ladder escapes', 'Pivoting templates'];

/** Each card after its prerequisites, otherwise in the catalogue's order. */
const ordered = (cards: Card[]): Card[] => {
    const byId = new Map(cards.map(card => [card.id, card]));
    const result: Card[] = [];
    const placed = new Set<string>();
    const place = (card: Card) => {
        if (placed.has(card.id)) return;
        placed.add(card.id);
        card.prerequisites.forEach(id => byId.has(id) && place(byId.get(id)!));
        result.push(card);
    };
    cards.forEach(place);
    return result;
};

export const CARDS: Card[] = ordered(fromCatalogue().map(card => ['template', 'pivot', 'escape', 'run'].includes(card.kind)
    ? { ...card, note: [goalText(card), card.note].filter(Boolean).join(' ') }
    : card));

export const CATEGORY_ORDER = Object.values(CATEGORIES);

export const cardById = new Map(CARDS.map(card => [card.id, card]));

/** Unproven ladder escapes: no card, but the prover still tries them. */
export const SILENT_ESCAPES: Card[] = (catalogue as Entry[])
    .filter(entry => entry.category === 'ladder-escape-templates' && !cardById.has(entry.id))
    .map(entry => ({ id: entry.id, name: entry.name, category: CATEGORIES[entry.category], kind: 'carrier', hexboard: hexboardOf(entry), source: entry.source, prerequisites: [], claims: entry.claims ?? [] }));

/** Every card, and the silent escapes, by id, catalogue templates and pivots as such even if unproven: for the solver and the scripts that prove and check templates. */
export const problemById = new Map([
    ...(catalogue as Entry[]).map(entry => cardOf(entry, () => true)).filter((card): card is Card => card !== null),
    ...SILENT_ESCAPES,
].map(card => [card.id, card]));
