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
 *   sequence  Play Red's numbered moves; Blue's are played for you. Paint the space they need,
 *             if the diagram marks it.
 *   carrier   Paint the space a pattern needs around its stones (ladder escapes, switchbacks...).
 *   cells     Find the marked cells (dead, captured...).
 *
 * After the cards written here come those made from the catalogue (data/catalogue.json), by
 * `cardOf`.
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
    /** A sequence, pivot or escape whose diagram marks the space it needs: the player also paints that space. */
    space?: boolean;
}

const WIKI = 'https://www.hexwiki.net/index.php/';

const WRITTEN: Card[] = [
    {
        id: 'bridge', name: 'Bridge', category: 'Interior templates', kind: 'template',
        hexboard: 'size="3x2" edges="none" visible="area(b1,a2,a3,b2)" contents="R a3 R b1"',
        source: `${WIKI}Bridge`, prerequisites: [],
    },
    {
        id: 'edge-ii', name: 'Edge template II', category: 'Edge templates', kind: 'template',
        hexboard: 'size="2x2" edges="bottom" visible="-a1" contents="R b1"',
        source: `${WIKI}Edge_template_II`, prerequisites: [],
    },
    {
        id: 'direct-fork', name: 'Fork of direct connections', category: 'Edge templates', kind: 'cells',
        hexboard: 'size="3x4" edges="bottom" contents="R b1 c1 a3 c3 E *:a2 *:b2 *:c2"',
        source: `${WIKI}Ziggurat`, prerequisites: ['bridge', 'edge-ii'],
        note: 'Find every cell where one red stone would connect the top stones to the edge at once. '
            + 'Two of them that do not overlap make a fork: Blue can take only one.',
    },
    {
        id: 'fork', name: 'Fork', category: 'Edge templates', kind: 'cells',
        hexboard: 'size="3x4" edges="bottom" visible="area(c1,a3,d3,d1)" contents="R c1 E *:b2 *:d2"',
        source: `${WIKI}Ziggurat`, prerequisites: ['direct-fork'],
        note: 'A fork: two threats that do not overlap. Blue can stop only one, so Red is connected. '
            + 'Find two cells where a red stone would connect with templates you know, using cells that do not overlap.',
    },
    {
        id: 'ziggurat', name: 'Ziggurat (III1a)', category: 'Edge templates', kind: 'template',
        hexboard: 'size="3x4" edges="bottom" visible="area(c1,a3,d3,d1)" contents="R c1"',
        source: `${WIKI}Ziggurat`, prerequisites: ['bridge', 'edge-ii', 'fork'],
    },
    {
        id: 'dead-interior-1', name: 'Dead cell: surrounded by a red ring', category: 'Inferior cells', kind: 'cells',
        hexboard: 'size="2x3" edges="none" visible="-a1" contents="R a2 b1 c1 c2 E *:b2"',
        source: `${WIKI}Dead_cell`, prerequisites: [],
        note: 'A dead cell: its colour cannot change who wins. Find it.',
    },
    {
        id: 'dead-edge-1', name: 'Dead cell on the edge', category: 'Inferior cells', kind: 'cells',
        hexboard: 'size="2x5" edges="bottom" visible="-a1" contents="R b2 d2 E *:c2"',
        source: `${WIKI}Dead_cell`, prerequisites: ['edge-ii'],
        note: 'Find the dead cell.',
    },
    {
        id: 'captured-ii', name: 'Captured cells of template II', category: 'Inferior cells', kind: 'cells',
        hexboard: 'size="5x5" edges="bottom" visible="area(c3,a5,d5,d3)" contents="R c4 S red:(b5 c5)"',
        source: `${WIKI}Captured_cell`, prerequisites: ['edge-ii'],
        note: 'Find the cells Red has captured: if Blue plays one, Red plays the other and Blue\'s stone is dead.',
    },
    {
        id: 'iii-1b', name: 'Edge template III1b', category: 'Edge templates', kind: 'template',
        hexboard: 'size="3x5" edges="bottom" visible="area(c1,a3,e3,e1)" contents="R d1 S c3"',
        source: `${WIKI}Edge_template_III1b`, prerequisites: ['ziggurat'],
        note: 'The shaded cell is not part of the template: Blue may own it.',
    },
    {
        id: 'iii-2a', name: 'Edge template III2a', category: 'Edge templates', kind: 'template',
        hexboard: 'size="3x3" edges="bottom" visible="-a1" contents="R b1 c1"',
        source: `${WIKI}Edge_template_III2a`, prerequisites: ['ziggurat'],
    },
    {
        id: 'wheel', name: 'Wheel', category: 'Interior templates', kind: 'template',
        hexboard: 'size="3x3" edges="none" visible="-a1 c3" contents="R a3 R b1 R c2"',
        source: `${WIKI}Wheel`, prerequisites: ['bridge'],
    },
    {
        id: 'trapezoid', name: 'Trapezoid', category: 'Interior templates', kind: 'template',
        hexboard: 'size="3x3" edges="none" visible="-c3" contents="R a1 a3 b3 c1"',
        source: `${WIKI}Trapezoid`, prerequisites: ['bridge'],
    },
    {
        id: 'crescent', name: 'Crescent', category: 'Interior templates', kind: 'template',
        hexboard: 'size="3x3" edges="none" visible="-c3" contents="R a1 a3 b3 c2"',
        source: `${WIKI}Crescent`, prerequisites: ['bridge'],
    },
    {
        id: 'pivot-ii', name: 'Pivoting template, 2nd row', category: 'Pivoting templates', kind: 'pivot',
        hexboard: 'size="2x3" edges="bottom" visible="-b1" contents="R A:a1 E B:c1"',
        source: `${WIKI}Pivoting_template`, prerequisites: ['edge-ii'],
        note: 'Red connects A to the edge, or plays B and connects B.',
    },
    {
        id: 'iv-1a', name: 'Edge template IV1a', category: 'Edge templates', kind: 'template',
        hexboard: 'size="4x7" edges="bottom" visible="area(e1,c2,a4,g4,g2,f1)" contents="R e1"',
        source: `${WIKI}Edge_template_IV1a`, prerequisites: ['ziggurat', 'iii-1b'],
    },
    {
        id: 'iv-2a', name: 'Edge template IV2a', category: 'Edge templates', kind: 'template',
        hexboard: 'size="4x4" edges="bottom" visible="area(c1,b2,a4,d4,d1)" contents="R c1 d1"',
        source: `${WIKI}Edge_template_IV2a`, prerequisites: ['ziggurat'],
    },
    {
        id: 'iv-2b', name: 'Edge template IV2b', category: 'Edge templates', kind: 'template',
        hexboard: 'size="4x5" edges="bottom" visible="area(c1,b2,a4,e4,e2,d1)" contents="R c1 b2"',
        source: `${WIKI}Edge_template_IV2b`, prerequisites: ['ziggurat'],
    },
    {
        id: 'iv-2d', name: 'Edge template IV2d', category: 'Edge templates', kind: 'template',
        hexboard: 'size="4x4" edges="bottom" visible="area(d1,a4,d4)" contents="R d1 b3"',
        source: `${WIKI}Edge_template_IV2d`, prerequisites: ['ziggurat'],
    },
    {
        id: 'pivot-iii-a', name: 'Pivoting template, 3rd row', category: 'Pivoting templates', kind: 'pivot',
        hexboard: 'size="3x5" edges="bottom" visible="area(c1,a3,d3,e1)-d1" contents="R A:c1 E B:e1"',
        source: `${WIKI}Pivoting_template`, prerequisites: ['ziggurat', 'pivot-ii'],
        note: 'Red connects A to the edge, or plays B and connects B.',
    },
    {
        id: 'iv-1b', name: 'Edge template IV1b', category: 'Edge templates', kind: 'template',
        hexboard: 'size="4x8" edges="bottom" visible="area(e1,c2,a4,h4,h2,g1)" contents="R f1 S e3"',
        source: `${WIKI}Edge_template_IV1b`, prerequisites: ['iv-1a'],
        note: 'The shaded cell is not part of the template: Blue may own it.',
    },
    {
        id: 'toms-move', name: "Tom's move", category: 'Edge templates', kind: 'puzzle',
        hexboard: 'size="5x7" edges="bottom" visible="-(a2 a1 b1 f1 g1 g2)" contents="R arrow(12):b2 a3 a4 B b3 a5"',
        source: `${WIKI}Tom%27s_move`, prerequisites: ['ziggurat', 'iv-2b'],
        note: 'A 2nd and 4th row parallel ladder: connect the stone marked with an arrow, which is connected upwards.',
    },
    {
        id: 'switchback', name: 'Switchback, 2nd to 4th row', category: 'Switchbacks', kind: 'puzzle',
        hexboard: 'size="4x8" edges="bottom" visible="d1--h1 c2--h2 c3--g3 c4--g4" contents="R arrow(12):d1 c2 h1 B d2"',
        source: `${WIKI}Switchback`, prerequisites: ['bridge', 'edge-ii'],
        note: 'Push a 2nd row ladder to the right from the stone marked ↑, toward the stone on the 4th row. '
            + 'Then switch back: connect that stone to the edge, and ladder along the 4th row back to the stone marked ↑.',
    },
    {
        id: 'foldback-c4', name: 'Foldback, 4th to 2nd row', category: 'Foldbacks', kind: 'sequence',
        hexboard: 'size="5x8" edges="bottom right" contents="R e1 B d1--h1 h2 a3 R f2 R c1 B b3 R 1:c2 B 2:c3 R 3:d2 B 4:d3 R 5:e2 B 6:f3 R 7:e3 B 8:d5 R 9:d4 B 10:c5 R 11:c4"',
        source: `${WIKI}Foldback`, prerequisites: ['edge-ii'],
        note: 'A 4th row ladder runs right toward the red stones ahead. Fold it back into a 2nd row ladder.',
    },
];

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
    // Nothing checks a numbered line.
    if (/(?:^|\s)\d+:/.test(contents)) kind = null;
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
        space: kind !== 'template' && SPACES.has(entry.category) && region,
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
    const order = Object.values(CATEGORIES);
    cards.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
    const ids = new Set([...WRITTEN, ...cards].map(card => card.id));
    return cards.map(card => {
        const prerequisites = card.prerequisites.filter(id => ids.has(id));
        return { ...card, prerequisites: prerequisites.length || !AFTER_ZIGGURAT.includes(card.category) ? prerequisites : ['ziggurat'] };
    });
};

/** Categories whose cards with no prerequisites in the catalogue come after the ziggurat, not on the first day. */
const AFTER_ZIGGURAT = ['Edge templates', 'Ladder creation templates', 'Ladder escapes', 'Pivoting templates'];

/** Ladders come after the rest, then the patterns built on them, written cards included. */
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

export const CARDS: Card[] = ordered([...WRITTEN, ...fromCatalogue()].map(card => card.kind === 'template'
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
    ...WRITTEN,
    ...(catalogue as Entry[]).map(entry => cardOf(entry, () => true)).filter((card): card is Card => card !== null),
    ...SILENT_ESCAPES,
].map(card => [card.id, card]));
