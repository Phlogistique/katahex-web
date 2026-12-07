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
 *   puzzle    Red to move connects the stone marked with an arrow.
 *   sequence  Play Red's numbered moves; Blue's are played for you.
 *   cells     Find the marked cells (dead, captured...).
 */

export type CardKind = 'template' | 'pivot' | 'puzzle' | 'sequence' | 'cells';

export interface Card {
    id: string;
    name: string;
    category: string;
    kind: CardKind;
    hexboard: string;
    source: string;
    prerequisites: string[];
    note?: string;
}

const WIKI = 'https://www.hexwiki.net/index.php/';

export const CARDS: Card[] = [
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
        id: 'ziggurat', name: 'Ziggurat (III1a)', category: 'Edge templates', kind: 'template',
        hexboard: 'size="3x4" edges="bottom" visible="area(c1,a3,d3,d1)" contents="R c1"',
        source: `${WIKI}Ziggurat`, prerequisites: ['bridge', 'edge-ii'],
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
        hexboard: 'size="4x4" edges="bottom" visible="area(d1,a4,d4)" contents="R arrow(12):d1 b3"',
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
        id: 'toms-move', name: "Tom's move", category: 'Ladder escapes', kind: 'puzzle',
        hexboard: 'size="5x7" edges="bottom" visible="-(a2 a1 b1 f1 g1 g2)" contents="R arrow(12):b2 a3 a4 B b3 a5"',
        source: `${WIKI}Tom%27s_move`, prerequisites: ['ziggurat', 'iv-2b'],
        note: 'A 2nd and 4th row parallel ladder: connect the stone marked with an arrow, which is connected upwards.',
    },
    {
        id: 'switchback-a4', name: 'Switchback, 2nd to 4th row', category: 'Switchbacks', kind: 'sequence',
        hexboard: 'size="4x8" edges="bottom" contents="R arrow(12):d1 B d2 R h1 B b2 R c2 B b4 R 1:c3 B 2:c4 R 3:d3 B 4:d4 R 5:e3 B 6:e4 R 7:g3 B 8:f3"',
        source: `${WIKI}Switchback`, prerequisites: ['edge-ii'],
        note: 'Red\'s 2nd row ladder runs left into the stone on the 4th row. Turn it into a 4th row ladder running right.',
    },
    {
        id: 'foldback-c4', name: 'Foldback, 4th to 2nd row', category: 'Foldbacks', kind: 'sequence',
        hexboard: 'size="5x8" edges="bottom right" contents="R e1 B d1--h1 h2 a3 R f2 R c1 B b3 R 1:c2 B 2:c3 R 3:d2 B 4:d3 R 5:e2 B 6:f3 R 7:e3 B 8:d5 R 9:d4 B 10:c5 R 11:c4"',
        source: `${WIKI}Foldback`, prerequisites: ['edge-ii'],
        note: 'A 4th row ladder runs right toward the stone at c4. Fold it back into a 2nd row ladder.',
    },
];

export const cardById = new Map(CARDS.map(card => [card.id, card]));
