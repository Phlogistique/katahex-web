/*
 * Lists the attacks on templates in PlayHex games between two humans, for the relevance study
 * (see ../relevance.md). Run from ui/:
 *   npx esbuild src/templates/notes/relevance/attacks.ts --bundle --platform=node --outfile=build/attacks.cjs
 *   node build/attacks.cjs <export.json.gz> <attacks.jsonl> [stride]
 *
 * An attack: the opponent plays the first move inside the cells of a template that one player has
 * on the board, at a moment when no simpler template connects the same stones ("attacked" in
 * scripts/occurrence.ts, whose search this copies). One line per attack: the game, `k` the moves
 * played up to the attack included, the template, its empty cells as board cells in the
 * template's own order, the attacked cell and the reply as indexes into them (-1: outside).
 *
 * With a .jsonl source instead of an export, it lists the templates that the last move of each of
 * its lines makes, for missed.py.
 *
 * `own`: the template's owner played that first move, and nobody had attacked.
 *
 * The patterns named "fake:<id>" are the false twins: an edge template moved one row up, which
 * connects nothing.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { problemById } from '../../cards.js';
import { ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey } from '../../geometry.js';
import { cellName, replay } from '../../staticWin.js';
import { positionOf } from '../../template.js';

interface Variant { own: Hex[]; opponent: Hex[]; carrier: Hex[]; terminals: Hex[]; row: number }

const patterns = [...problemById.values()].flatMap(card => {
    if (/(?:"|\s)\d+:/.test(card.hexboard) || !/edges="(bottom|none)"/.test(card.hexboard)) return [];
    if (!['template', 'pivot'].includes(card.kind) || ['Ladders', 'Ladder escapes'].includes(card.category)) return [];
    const position = positionOf(card);
    if (!position.red.length) return [];
    const stones = new Set([...position.red, ...position.blue].map(hexKey));
    const carrier = position.region.filter(h => !stones.has(hexKey(h)));
    const weak = card.kind === 'pivot' || position.ladders.length > 0;
    return [0, ...position.edge ? [1] : []].map(up => {
        const seen = new Set<string>();
        const variants: Variant[] = [];
        for (const symmetry of position.edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES) {
            const lift = (h: Hex) => ({ c: symmetry(h).c, r: symmetry(h).r + up });
            const origin = lift(position.red[0]);
            const place = (hexes: Hex[]) => hexes.map(lift).map(h => ({ c: h.c - origin.c, r: position.edge ? h.r : h.r - origin.r }));
            const variant = { row: origin.r, own: place(position.red), opponent: place(position.blue), carrier: place(carrier), terminals: place(position.terminals) };
            const key = JSON.stringify([variant.own, variant.opponent, variant.carrier].map(hexes => hexes.map(hexKey).sort()));
            if (!seen.has(key)) variants.push(variant);
            seen.add(key);
        }
        return { id: (up ? 'fake:' : '') + card.id, edge: position.edge, rank: (weak ? 1000 : 2000) - carrier.length, variants };
    });
});

/** Every template on the board at some moment of a game, grouped by the stones it connects. */
const templatesOf = (n: number, moves: string[]) => {
    const { owner, time } = replay(n, moves);
    const width = 2 * n + 1;
    const hits = new Map<string, any[]>();
    for (let f = 0; f < 4; f++) {
        // One player's view with one of their edges at the bottom, as in occurrence.ts.
        const player = f < 2 ? 1 : 2;
        const cells = new Int32Array(width * (n + 1)).fill(-1);
        for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) {
            const turned = f % 2 ? [n + 1 - x, n + 1 - y] : [x, y];
            const [bx, by] = f < 2 ? turned : [turned[1], turned[0]];
            cells[x + y + (n - y + 1) * width] = bx - 1 + (by - 1) * n;
        }
        const stones = [...cells.keys()].filter(i => cells[i] >= 0 && owner[cells[i]] === player);
        for (const pattern of patterns) {
            if (!pattern.edge && f % 2) continue;
            stones.forEach(index => {
                const [c0, r0] = [index % width, Math.floor(index / width)];
                const at = (h: Hex) => {
                    const [c, r] = [h.c + c0, pattern.edge ? h.r : h.r + r0];
                    return r < 1 || r > n || c < 0 || c >= width ? -1 : cells[c + r * width];
                };
                for (const v of pattern.variants) {
                    if (pattern.edge && v.row !== r0) continue;
                    let first = -1;
                    const holds = (hexes: Hex[], who: number) => hexes.every(h => {
                        const i = at(h);
                        if (i < 0 || owner[i] !== who) return false;
                        first = Math.max(first, time[i]);
                        return true;
                    });
                    if (!holds(v.own, player) || !holds(v.opponent, 3 - player)) continue;
                    const carrier = v.carrier.map(at);
                    if (carrier.some(i => i < 0 || time[i] < first)) continue;
                    const last = Math.min(moves.length, ...carrier.map(i => time[i]));
                    const key = `${f} ${pattern.edge} ${v.terminals.map(at).sort((a, b) => a - b)}`;
                    if (!hits.has(key)) hits.set(key, []);
                    hits.get(key)!.push({ id: pattern.id, rank: pattern.rank, first: first + 1, last, carrier, player });
                }
            });
        }
    }
    return { owner, time, groups: [...hits.values()] };
};

/** Whether a simpler template of the group is there when move `at` is played (`at`: the number of moves before it). */
const hidden = (group: any[], rank: number, at: number) => group.some(o => !o.id.startsWith('fake:') && o.rank > rank && o.first <= at && o.last >= at);

const [source, out, stride = '1'] = process.argv.slice(2);
if (source.endsWith('.jsonl')) {
    // Lines { n, lines: { name: moves } }: the templates each line's last move makes.
    writeFileSync(out, readFileSync(source, 'utf8').split('\n').filter(Boolean).map(text => {
        const row = JSON.parse(text);
        const made = Object.fromEntries(Object.entries(row.lines as Record<string, string[]>).map(([name, moves]) => [name, [...new Set(
            templatesOf(row.n, moves).groups.flatMap(group => group.filter(t => t.first === moves.length && !hidden(group, t.rank, t.first)).map(t => t.id)),
        )]]));
        return `${JSON.stringify({ ...row, lines: undefined, made })}\n`;
    }).join(''));
    process.exit();
}
writeFileSync(out, '');
const games = (JSON.parse(gunzipSync(readFileSync(source)).toString()) as any[])
    .filter(g => g.playerRedType === 'player' && g.playerBlueType === 'player' && g.boardsize >= 11 && g.boardsize <= 14 && g.handicap === 0)
    .filter((_, i) => i % Number(stride) === 0);
for (const game of games) {
    const moves: string[] = game.moves.split(' ');
    const n: number = game.boardsize;
    const { owner, time, groups } = templatesOf(n, moves);
    for (const group of groups) for (const { id, rank, last, carrier, player } of group) {
        if (last >= moves.length) continue;
        if (hidden(group, rank, last)) continue;
        const attacked = carrier.findIndex((i: number) => time[i] === last);
        const own = owner[carrier[attacked]] === player;
        appendFileSync(out, `${JSON.stringify({
            game: game.id, n, k: last + 1, own, player: player === 1 ? 'red' : 'blue', id,
            carrier: carrier.map((i: number) => cellName(i % n + 1, Math.floor(i / n) + 1)),
            attacked, reply: last + 1 < moves.length && /^[a-z]+\d+$/.test(moves[last + 1]) ? carrier.findIndex((i: number) => time[i] === last + 1) : null,
        })}\n`);
    }
}
console.log(`${games.length} games`);
