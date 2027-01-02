/*
 * Writes src/templates/data/occurrence.json: in how many real games each pattern occurs, from a
 * PlayHex export (https://playhex.org/export-data/, a .json.gz file). Run from ui/ (about half an hour):
 *   npm run script occurrence -- <export.json.gz>
 * With --humans, only games between two humans, written to data/occurrence-humans.json (about two minutes).
 *
 * For each pattern, the number of games where, for either player, with the pattern's edge on one
 * of that player's edges:
 *   - present: at some moment the player has the pattern's red stones, the opponent its blue
 *     stones, and its other cells are empty. A ladder escape also needs a ladder arriving: the
 *     ladder stone and two earlier ones, with Blue's blocks (ladders.ts). Stones that the card takes
 *     as joined outside its diagram must be joined there, by contact, by bridges or through the
 *     player's other edge, and a stone it takes as connected to the edge must be: see `outside`.
 *   - needed: present at a moment when no simpler template connects the same stones. A template
 *     is simpler if it has a smaller carrier, or a stronger goal: connecting beats a pivot or a
 *     ladder. For stones joined outside, so is any template that connects one of them alone.
 *     Ladder escapes and inferior cells are always needed when present. Selinger's
 *     ladder L_k is needed while no template connects its stone, and makes no other pattern
 *     unneeded: almost every stone on rows 2 to 5 has one, which would hide every pivot and ladder
 *     creation template.
 *   - attacked: the opponent played in its carrier while it was needed.
 *
 * Stones are never removed in Hex, so a placement is present from the move that completes its
 * stones until the first move in its carrier. The script reads, for each cell, the move that
 * filled it, and checks each placement once instead of replaying the game.
 */
import { readFileSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { type Card, problemById } from '../src/templates/cards.js';
import { ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey, NEIGHBOURS } from '../src/templates/geometry.js';
import { escapeOf } from '../src/templates/ladders.js';
import { replay as replayMoves } from '../src/templates/staticWin.js';
import { positionOf } from '../src/templates/template.js';

const OWN = 1;
const OPPONENT = 2;

interface Variant {
    /** The row of the anchor stone, for an edge pattern: it must sit that far from the edge. */
    row: number;
    /** Cells relative to the anchor, the first own stone (the first stone if there is none). */
    own: Hex[];
    opponent: Hex[];
    carrier: Hex[];
    /** The stones the pattern connects. */
    terminals: Hex[];
    /** Groups of stones that must be joined outside the carrier, and stones that must be connected to the edge there. */
    joined: Hex[][];
    grounded: Hex[];
}

interface Pattern {
    id: string;
    edge: boolean;
    anchor: number;
    /** Which patterns can make this one unneeded: those of higher rank. Null if none can. */
    rank: number | null;
    /** Selinger's ladder L_k: it makes no other pattern unneeded. */
    ladder: boolean;
    variants: Variant[];
}

/** The stones and empty cells a card's pattern needs, the stones it connects, and its rank. */
const shapeOf = (card: Card) => {
    const position = positionOf(card);
    const escape = escapeOf(card);
    if (escape) {
        const { ladder } = escape.arrivals[0];
        const { red: [stone], carrier } = escape.pattern;
        return { position, own: [stone, ...position.red, ...ladder.red], opponent: [...position.blue, ...ladder.blue], carrier, terminals: [stone], joined: [], grounded: escape.pattern.kind === 'escape' ? escape.pattern.grounded : [], rank: null };
    }
    const stones = new Set([...position.red, ...position.blue].map(hexKey));
    const carrier = position.region.filter(h => !stones.has(hexKey(h)));
    const weak = card.kind === 'pivot' || position.ladders.length > 0;
    const strength = card.kind === 'template' && !weak ? 2 : weak ? 1 : 0;
    // L_k ranks above the weak patterns and below the templates.
    const ladder = card.category === 'Ladders';
    const rank = ladder ? 1000 : strength ? strength * 1000 - carrier.length : null;
    return { position, own: position.red, opponent: position.blue, carrier, terminals: ladder ? position.red : position.terminals, joined: position.joined.filter(group => group.length > 1), grounded: [], rank };
};

const patterns: Pattern[] = [];
for (const card of problemById.values()) {
    // Numbered lines show a sequence, and other edges a corner or a whole board.
    if (/(?:"|\s)\d+:/.test(card.hexboard) || !/edges="(bottom|none)"/.test(card.hexboard)) continue;
    if (card.category === 'Ladder escapes' && !escapeOf(card)) continue;
    const { position, own, opponent, carrier, terminals, joined, grounded, rank } = shapeOf(card);
    if (!own.length && !opponent.length) continue;
    const anchor = own.length ? OWN : OPPONENT;
    const seen = new Set<string>();
    const variants: Variant[] = [];
    for (const symmetry of position.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES) {
        const origin = symmetry((anchor === OWN ? own : opponent)[0]);
        const place = (hexes: Hex[]) => hexes.map(symmetry).map(h => ({ c: h.c - origin.c, r: position.edge ? h.r : h.r - origin.r }));
        const variant = { row: origin.r, own: place(own), opponent: place(opponent), carrier: place(carrier), terminals: place(terminals), joined: joined.map(place), grounded: place(grounded) };
        const key = JSON.stringify([variant.own, variant.opponent, variant.carrier].map(hexes => hexes.map(hexKey).sort()));
        if (!seen.has(key)) variants.push(variant);
        seen.add(key);
    }
    patterns.push({ id: card.id, edge: position.edge, anchor, rank, ladder: card.category === 'Ladders', variants });
}

interface Game {
    boardsize: number;
    moves: string;
    playerRedType: string;
    playerBlueType: string;
}

const replay = (game: Game) => {
    const moves = game.moves.split(' ');
    return { n: game.boardsize, length: moves.length, ...replayMoves(game.boardsize, moves) };
};

/**
 * The board seen by one player with one of their edges at the bottom, in the trainer's
 * coordinates (geometry.ts): c = x + y and r = n - y + 1. Frames 0 and 1 are Red's (bottom and
 * top edge), 2 and 3 Blue's (right and left edge), by transposing the board.
 */
const frameOf = ({ n, time, owner }: ReturnType<typeof replay>, frame: number) => {
    const width = 2 * n + 1;
    const gridTime = new Int32Array(width * (n + 1)).fill(-1);
    const gridOwner = new Uint8Array(width * (n + 1));
    const player = frame < 2 ? 1 : 2;
    const stones: number[][] = [[], []];
    for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) {
        const turned = frame % 2 ? [n + 1 - x, n + 1 - y] : [x, y];
        const [bx, by] = frame < 2 ? turned : [turned[1], turned[0]];
        const cell = bx - 1 + (by - 1) * n;
        const index = x + y + (n - y + 1) * width;
        gridTime[index] = time[cell];
        gridOwner[index] = owner[cell] === 0 ? 0 : owner[cell] === player ? OWN : OPPONENT;
        if (owner[cell]) stones[gridOwner[index] - 1].push(index);
    }
    return { n, width, gridTime, gridOwner, stones };
};

type Frame = ReturnType<typeof frameOf>;

interface Placement {
    pattern: number;
    rank: number | null;
    /** Present in the positions after moves first - 1 to last - 1 (last: the move that fills its carrier). */
    first: number;
    last: number;
    intruded: boolean;
    carrier: number[];
    terminals: number[];
    joined: number[][];
    grounded: number[];
    /** Templates that connect one of the joined stones alone. */
    alone?: Placement[];
}

/** The placement of a variant at (c0, r0), if present at some moment, and the stones it connects. */
const placed = (frame: Frame, variant: Variant, c0: number, r0: number, edge: boolean, length: number) => {
    const { n, width, gridTime, gridOwner } = frame;
    const at = (h: Hex) => {
        const c = h.c + c0;
        const r = edge ? h.r : h.r + r0;
        return r < 1 || r > n || c < 0 || c >= width ? -1 : c + r * width;
    };
    let stones = -1;
    for (const [hexes, who] of [[variant.own, OWN], [variant.opponent, OPPONENT]] as const) for (const h of hexes) {
        const index = at(h);
        if (index < 0 || gridOwner[index] !== who) return null;
        stones = Math.max(stones, gridTime[index]);
    }
    let last = length;
    let intruder = 0;
    for (const h of variant.carrier) {
        const index = at(h);
        if (index < 0 || gridTime[index] < 0 || gridTime[index] <= stones) return null;
        if (gridTime[index] < last) [last, intruder] = [gridTime[index], gridOwner[index]];
    }
    if (stones >= length) return null;
    return {
        first: stones + 1, last, intruded: intruder === OPPONENT, carrier: variant.carrier.map(at),
        terminals: variant.terminals.map(at).sort((a, b) => a - b), joined: variant.joined.map(group => group.map(at)), grounded: variant.grounded.map(at),
    };
};

/** Whether the intervals cover every position from `from` to `to`. */
const covered = (intervals: { first: number; last: number }[], from: number, to: number) => {
    let next = from;
    for (const { first, last } of [...intervals].sort((a, b) => a.first - b.first)) {
        if (first > next) break;
        next = Math.max(next, last + 1);
    }
    return next > to;
};

/**
 * For a game, whether what a placement takes as connected outside its carrier is, after `m` moves.
 * Stones are joined by contact and by bridges; a group is connected to an edge by a stone on its row
 * or by a template of one stone in `templates`, by frame. Bridges and templates must be clear of the carrier,
 * but may overlap each other.
 */
const outside = (frames: Frame[], templates: Placement[][]) => (f: number, { carrier, joined, grounded }: Placement, m: number): boolean => {
    const { n, width, gridTime, gridOwner } = frames[f];
    const own = (i: number) => gridOwner[i] === OWN && gridTime[i] < m;
    const free = (i: number) => gridTime[i] >= m && !carrier.includes(i);
    const around = NEIGHBOURS.map(([c, r]) => c + r * width);
    const groupOf = (start: number) => {
        const group = new Set([start]);
        for (const i of group) for (const a of around) {
            if (own(i + a)) group.add(i + a);
            for (const b of around) if (around.includes(a - b) && free(i + a) && free(i + b) && own(i + a + b)) group.add(i + a + b);
        }
        return group;
    };
    // The same cell in the frame of the player's other edge, which is half a turn away.
    const turned = (i: number) => 2 * n + 2 - i % width + (n + 1 - Math.floor(i / width)) * width;
    const reaches = (group: Set<number>, top: boolean) => {
        const turn = top ? turned : (i: number) => i;
        const cells = new Set([...group].map(turn)), taken = new Set(carrier.map(turn));
        return [...cells].some(i => i < 2 * width)
            || templates[top ? f ^ 1 : f].some(t => t.first <= m && m <= t.last && cells.has(t.terminals[0]) && !t.carrier.some(i => taken.has(i)));
    };
    return grounded.every(i => reaches(groupOf(i), false)) && joined.every(([first, ...rest]) => {
        const group = groupOf(first);
        return rest.every(i => group.has(i) || (reaches(group, true) && reaches(groupOf(i), true)));
    });
};

const PRESENT = 1;
const NEEDED = 2;
const ATTACKED = 4;

/** For each pattern, which of PRESENT, NEEDED and ATTACKED hold in a game. */
const occurrences = (game: Game): Uint8Array => {
    const board = replay(game);
    const groups = new Map<string, Placement[]>();
    const add = (f: number, placement: Placement) => {
        const key = `${f} ${patterns[placement.pattern].edge} ${placement.terminals}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(placement);
    };
    const frames = [0, 1, 2, 3].map(f => frameOf(board, f));
    /** The templates that connect one stone to the edge, by frame, and the placements that need something outside their carrier. */
    const templates: Placement[][] = frames.map(() => []);
    const dependent: [number, Placement][] = [];
    frames.forEach((frame, f) => patterns.forEach((pattern, p) => {
        // A pattern with no edge has every orientation among its variants.
        if (!pattern.edge && f % 2) return;
        for (const index of frame.stones[pattern.anchor - 1]) {
            const c0 = index % frame.width;
            const r0 = Math.floor(index / frame.width);
            for (const variant of pattern.variants) {
                if (pattern.edge && variant.row !== r0) continue;
                const hit = placed(frame, variant, c0, r0, pattern.edge, board.length);
                if (!hit) continue;
                const placement = { pattern: p, rank: pattern.rank, ...hit };
                if (hit.joined.length || hit.grounded.length) {
                    dependent.push([f, placement]);
                    continue;
                }
                add(f, placement);
                if (pattern.edge && pattern.rank !== null && pattern.rank > 1000 && hit.terminals.length === 1) templates[f].push(placement);
            }
        }
    }));
    const connected = outside(frames, templates);
    for (const [f, placement] of dependent) {
        const { terminals, joined } = placement;
        const alone = joined[0]?.length === terminals.length ? templates[f].filter(t => terminals.includes(t.terminals[0])) : [];
        // One placement for each run of positions where it holds.
        for (let m = placement.first; m <= placement.last; m++) {
            if (!connected(f, placement, m)) continue;
            const first = m;
            while (m < placement.last && connected(f, placement, m + 1)) m++;
            add(f, { ...placement, first, last: m, intruded: placement.intruded && m === placement.last, alone });
        }
    }
    const found = new Uint8Array(patterns.length);
    for (const group of groups.values()) for (const placement of group) {
        const { rank, first, last, alone = [] } = placement;
        const simpler = rank === null ? [] : [...group.filter(other => other.rank !== null && other.rank > rank && !patterns[other.pattern].ladder), ...alone];
        found[placement.pattern] |= PRESENT;
        if (!covered(simpler, first, last)) found[placement.pattern] |= NEEDED;
        if (placement.intruded && !covered(simpler, last, last)) found[placement.pattern] |= ATTACKED;
    }
    return found;
};

const source = process.argv[2];
const humans = process.argv.includes('--humans');
const games = (JSON.parse(gunzipSync(readFileSync(source)).toString()) as Game[])
    .filter(game => !humans || (game.playerRedType === 'player' && game.playerBlueType === 'player'));
const counts = patterns.map(() => ({ present: 0, needed: 0, attacked: 0 }));
games.forEach((game, g) => {
    if (g % 50000 === 0) console.log(`${g} / ${games.length}`);
    occurrences(game).forEach((found, p) => {
        if (found & PRESENT) counts[p].present++;
        if (found & NEEDED) counts[p].needed++;
        if (found & ATTACKED) counts[p].attacked++;
    });
});

const byId = Object.fromEntries(patterns.map((pattern, p) => [pattern.id, counts[p]] as const).sort((a, b) => b[1].attacked - a[1].attacked));
writeFileSync(`src/templates/data/occurrence${humans ? '-humans' : ''}.json`, `${JSON.stringify({ source: source.split('/').pop(), games: games.length, patterns: byId }, null, 1)}\n`);
