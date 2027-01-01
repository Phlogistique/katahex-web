/*
 * Lists the attacks on templates in PlayHex games between two humans, for ../relevance.md. From ui/:
 *   npx esbuild src/templates/notes/relevance/attacks.ts --bundle --platform=node --outfile=build/attacks.cjs
 *   node build/attacks.cjs <export.json.gz> <attacks.jsonl>
 *
 * An attack: the opponent plays the first move inside the empty cells of a template that one
 * player has on the board, while no simpler template connects the same stones ("attacked" in
 * scripts/occurrence.ts, whose search this follows). One line per attack:
 *   - attacked, reply: the cell attacked and the owner's next move, as indexes into the template's
 *     empty cells; -1 for a reply elsewhere, null if the game stopped there;
 *   - broken: for the control, the index of a cell that Blue held before the template's last red
 *     stone came, every other cell being empty and no template connecting these stones; else null;
 *   - relinked: another template connects the same stones after the reply;
 *   - joined: the stones are connected when the game ends.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { problemById } from '../../cards.js';
import { ALL_SYMMETRIES, EDGE_SYMMETRIES, type Hex, hexKey, NEIGHBOURS } from '../../geometry.js';
import { replay } from '../../staticWin.js';
import { positionOf } from '../../template.js';

const patterns = [...problemById.values()].flatMap(card => {
    if (/(?:"|\s)\d+:/.test(card.hexboard) || !/edges="(bottom|none)"/.test(card.hexboard)) return [];
    if (!['template', 'pivot'].includes(card.kind) || ['Ladders', 'Ladder escapes'].includes(card.category)) return [];
    const { red, blue, region, terminals, edge, ladders } = positionOf(card);
    if (!red.length) return [];
    const stones = new Set([...red, ...blue].map(hexKey));
    const carrier = region.filter(h => !stones.has(hexKey(h)));
    const seen = new Set<string>();
    const variants = (edge ? EDGE_SYMMETRIES : ALL_SYMMETRIES).flatMap(symmetry => {
        const origin = symmetry(red[0]);
        const place = (hexes: Hex[]) => hexes.map(symmetry).map(h => ({ c: h.c - origin.c, r: edge ? h.r : h.r - origin.r }));
        const variant = { row: origin.r, own: place(red), opponent: place(blue), carrier: place(carrier), terminals: place(terminals) };
        const key = JSON.stringify([variant.own, variant.opponent, variant.carrier].map(hexes => hexes.map(hexKey).sort()));
        if (seen.has(key)) return [];
        seen.add(key);
        return [variant];
    });
    // A pivot or a ladder is a weaker goal than connecting.
    return [{ id: card.id, edge, weak: card.kind === 'pivot' || ladders.length > 0, size: carrier.length, variants }];
});
type Found = { id: string; weak: boolean; size: number; first: number; last: number; cells: number[]; broken: number | null; joined: boolean };

const simpler = (a: Found, b: Found) => a.broken === null && (b.broken !== null || (a.weak === b.weak ? a.size < b.size : b.weak));
/** Whether the template is on the board after `m` moves. */
const present = (t: Found, m: number) => t.first <= m && t.last >= m;

const [source, out] = process.argv.slice(2);
writeFileSync(out, '');
const games = (JSON.parse(gunzipSync(readFileSync(source)).toString()) as any[])
    .filter(g => g.playerRedType === 'player' && g.playerBlueType === 'player' && g.boardsize >= 11 && g.boardsize <= 14 && g.handicap === 0);
for (const game of games) {
    const moves: string[] = game.moves.split(' ');
    const n: number = game.boardsize;
    const { owner, time } = replay(n, moves);
    const width = 2 * n + 1;
    const lines: string[] = [];
    for (let f = 0; f < 4; f++) {
        // One player's view with one of their edges at the bottom, as in occurrence.ts.
        const player = f < 2 ? 1 : 2;
        const board = new Int32Array(width * (n + 1)).fill(-1);
        for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) {
            const turned = f % 2 ? [n + 1 - x, n + 1 - y] : [x, y];
            const [bx, by] = f < 2 ? turned : [turned[1], turned[0]];
            board[x + y + (n - y + 1) * width] = bx - 1 + (by - 1) * n;
        }
        const cellAt = (c: number, r: number) => r < 1 || r > n || c < 0 || c >= width ? -1 : board[c + r * width];
        const stones = [...board.keys()].filter(i => board[i] >= 0 && owner[board[i]] === player);
        // The player's groups at the end: group 0 touches the bottom edge.
        const group = new Map<number, number>();
        const fill = (start: number, g: number) => {
            const queue = [start];
            for (const i of queue) {
                const cell = board[i];
                if (group.has(cell)) continue;
                group.set(cell, g);
                for (const [dc, dr] of NEIGHBOURS) {
                    const next = cellAt(i % width + dc, Math.floor(i / width) + dr);
                    if (next >= 0 && owner[next] === player) queue.push(i + dc + dr * width);
                }
            }
        };
        stones.filter(i => i < 2 * width).forEach(i => fill(i, 0));
        stones.forEach(i => fill(i, i));

        const byStones = new Map<string, Found[]>();
        for (const { edge, weak, size, id, variants } of patterns) {
            if (!edge && f % 2) continue;
            for (const index of stones) for (const v of variants) {
                const [c0, r0] = [index % width, Math.floor(index / width)];
                if (edge && v.row !== r0) continue;
                const at = (h: Hex) => cellAt(h.c + c0, edge ? h.r : h.r + r0);
                let complete = -1;
                const holds = (hexes: Hex[], who: number) => hexes.every(h => {
                    const i = at(h);
                    if (i < 0 || owner[i] !== who) return false;
                    complete = Math.max(complete, time[i]);
                    return true;
                });
                if (!holds(v.own, player) || !holds(v.opponent, 3 - player)) continue;
                const cells = v.carrier.map(at);
                const filled = cells.flatMap((i, k) => i < 0 || time[i] < complete ? [k] : []);
                if (filled.length > 1 || filled.length && (cells[filled[0]] < 0 || owner[cells[filled[0]]] === player)) continue;
                const last = Math.min(moves.length, ...cells.flatMap((i, k) => k === filled[0] ? [] : [time[i]]));
                const ends = v.terminals.map(at);
                const groups = new Set([...ends.map(i => group.get(i)), ...edge ? [0] : []]);
                const key = `${edge} ${[...ends].sort((a, b) => a - b)}`;
                if (!byStones.has(key)) byStones.set(key, []);
                byStones.get(key)!.push({ id, weak, size, first: complete + 1, last, cells, broken: filled[0] ?? null, joined: groups.size === 1 });
            }
        }
        for (const same of byStones.values()) for (const t of same) {
            if (t.last >= moves.length || owner[t.cells.find(i => time[i] === t.last)!] === player) continue;
            if (same.some(o => simpler(o, t) && present(o, t.last))) continue;
            const reply = t.last + 1 < moves.length ? t.cells.findIndex(i => time[i] === t.last + 1) : null;
            lines.push(JSON.stringify({
                game: game.id, player: player === 1 ? 'red' : 'blue', id: t.id, broken: t.broken,
                attacked: t.cells.findIndex(i => time[i] === t.last), reply,
                relinked: same.some(o => o.broken === null && (t.weak || !o.weak) && present(o, t.last + 2)), joined: t.joined,
            }));
        }
    }
    if (lines.length) appendFileSync(out, `${lines.join('\n')}\n`);
}
console.log(`${games.length} games`);
