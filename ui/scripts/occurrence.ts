/*
 * Writes src/templates/data/occurrence.json: in how many real games each pattern occurs, from a
 * PlayHex export (https://playhex.org/export-data/, a .json.gz file). Run from ui/ (about half an hour):
 *   npx esbuild scripts/occurrence.ts --bundle --platform=node --outfile=/tmp/occurrence.cjs && node /tmp/occurrence.cjs <export.json.gz>
 * With --humans, only games between two humans, written to data/occurrence-humans.json (about two minutes).
 *
 * For each pattern, the number of games where, for either player, with the pattern's edge on one
 * of that player's edges:
 *   - present: at some moment the player has the pattern's red stones, the opponent its blue
 *     stones, and its other cells are empty. A ladder escape also needs a ladder arriving: the
 *     ladder stone and two earlier ones, with Blue's blocks (ladders.ts).
 *   - needed: present at a moment when no simpler template connects the same stones. A template
 *     is simpler if it has a smaller carrier, or a stronger goal: connecting beats a pivot or a
 *     ladder. Ladder escapes and inferior cells are always needed when present. Selinger's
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
import { ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey } from '../src/templates/geometry.js';
import { escapeOf } from '../src/templates/ladders.js';
import { positionOf } from '../src/templates/template.js';

const NEVER = 1 << 30;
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
        return { position, own: [stone, ...position.red, ...ladder.red], opponent: [...position.blue, ...ladder.blue], carrier, terminals: [stone], rank: null };
    }
    const stones = new Set([...position.red, ...position.blue].map(hexKey));
    const carrier = position.region.filter(h => !stones.has(hexKey(h)));
    const weak = card.kind === 'pivot' || position.ladders.length > 0;
    const strength = card.kind === 'template' && !weak ? 2 : weak ? 1 : 0;
    // L_k ranks above the weak patterns and below the templates.
    const ladder = card.category === 'Ladders';
    const rank = ladder ? 1000 : strength ? strength * 1000 - carrier.length : null;
    return { position, own: position.red, opponent: position.blue, carrier, terminals: ladder ? position.red : position.terminals, rank };
};

const patterns: Pattern[] = [];
for (const card of problemById.values()) {
    // Numbered lines show a sequence, and other edges a corner or a whole board.
    if (/(?:"|\s)\d+:/.test(card.hexboard) || !/edges="(bottom|none)"/.test(card.hexboard)) continue;
    if (card.category === 'Ladder escapes' && !escapeOf(card)) continue;
    const { position, own, opponent, carrier, terminals, rank } = shapeOf(card);
    if (!own.length && !opponent.length) continue;
    const anchor = own.length ? OWN : OPPONENT;
    const seen = new Set<string>();
    const variants: Variant[] = [];
    for (const symmetry of position.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES) {
        const origin = symmetry((anchor === OWN ? own : opponent)[0]);
        const place = (hexes: Hex[]) => hexes.map(symmetry).map(h => ({ c: h.c - origin.c, r: position.edge ? h.r : h.r - origin.r }));
        const variant = { row: origin.r, own: place(own), opponent: place(opponent), carrier: place(carrier), terminals: place(terminals) };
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

const column = (letters: string) => [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 96, 0);

/** For each cell (x + y * n, from 0), the move that filled it and who owns it: 1 Red, 2 Blue. */
const replay = (game: Game) => {
    const n = game.boardsize;
    const time = new Int32Array(n * n).fill(NEVER);
    const owner = new Uint8Array(n * n);
    const moves = game.moves.split(' ');
    moves.forEach((move, i) => {
        if (move === 'swap-pieces') {
            // Red's first stone becomes Blue's, mirrored across the long diagonal.
            const cell = owner.findIndex(o => o !== 0);
            const x = cell % n;
            const y = Math.floor(cell / n);
            owner[cell] = 0;
            time[cell] = NEVER;
            owner[y + x * n] = 2;
            time[y + x * n] = i;
            return;
        }
        const match = /^([a-z]+)(\d+)$/.exec(move);
        if (!match) return;
        const cell = column(match[1]) - 1 + (Number(match[2]) - 1) * n;
        time[cell] = i;
        owner[cell] = i % 2 ? 2 : 1;
    });
    return { n, time, owner, length: moves.length };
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
    return { first: stones + 1, last, intruded: intruder === OPPONENT, terminals: variant.terminals.map(at).sort((a, b) => a - b).join() };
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

const PRESENT = 1;
const NEEDED = 2;
const ATTACKED = 4;

/** For each pattern, which of PRESENT, NEEDED and ATTACKED hold in a game. */
const occurrences = (game: Game): Uint8Array => {
    const board = replay(game);
    const groups = new Map<string, Placement[]>();
    [0, 1, 2, 3].map(f => frameOf(board, f)).forEach((frame, f) => patterns.forEach((pattern, p) => {
        // A pattern with no edge has every orientation among its variants.
        if (!pattern.edge && f % 2) return;
        for (const index of frame.stones[pattern.anchor - 1]) {
            const c0 = index % frame.width;
            const r0 = Math.floor(index / frame.width);
            for (const variant of pattern.variants) {
                if (pattern.edge && variant.row !== r0) continue;
                const hit = placed(frame, variant, c0, r0, pattern.edge, board.length);
                if (!hit) continue;
                const key = `${f} ${pattern.edge} ${hit.terminals}`;
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key)!.push({ pattern: p, rank: pattern.rank, ...hit });
            }
        }
    }));
    const found = new Uint8Array(patterns.length);
    for (const group of groups.values()) for (const placement of group) {
        const { rank, first, last } = placement;
        const simpler = rank === null ? [] : group.filter(other => other.rank !== null && other.rank > rank && !patterns[other.pattern].ladder);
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
