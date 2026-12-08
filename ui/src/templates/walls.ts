/*
 * Blue's side of the solver: proofs that Blue cuts a red stone from the edge, built from Blue's
 * templates as Red's proofs are built from Red's.
 *
 * Blue cuts the stone off if it joins the cells outside the region on the stone's left to those
 * on its right, along a path that never crosses the vertical line above the stone: that path,
 * closed over the top by the outside, goes round the stone and not round the edge. So Blue's
 * goal is a connection, between two "edges" made of the outside cells, and Blue's templates
 * apply: Red's library with the colours swapped, turned any way, an edge template's edge being
 * any row of Blue cells in one group.
 */

import { ALL_SYMMETRIES, type Hex, hexKey, neighbours } from './geometry.js';
import { BLUE, doubleLinks, EMPTY, linkPath, type Pattern, RED, type Region } from './solver.js';

interface Link {
    groups: number[];
    carrier: number[];
}

interface Placement {
    stones: number[];
    carrier: number[];
    /** For an edge pattern: the Blue cells standing for its edge. */
    edge: number[];
}

export class Walls {
    /** Region cells, then the outside cells next to them: all of these Blue may connect through. */
    private readonly hexes: Hex[];
    private readonly index = new Map<string, number>();
    private readonly n: number;
    private readonly adjacent: number[][];
    /** Cells on the line above the stone, which Blue's wall may not use. */
    private readonly banned: Uint8Array;
    /** Outside cells: 1 on the stone's left, 2 on its right, 0 for the region and the line. */
    private readonly side: Uint8Array;
    /** Blue's template placements, by their first stone. */
    private readonly placements: Placement[][];
    /**
     * Bitsets of `words` words per placement, in the order of `placements` flattened: its stones
     * and edge in the region, then its carrier.
     */
    private readonly words: number;
    private readonly masks: Int32Array;
    /** Scratch space for `doubleLinks`. */
    private readonly pairCount: Int32Array;
    private readonly pairCells: Int32Array;

    constructor(region: Region, stone: Hex, patterns: Pattern[]) {
        this.n = region.size;
        this.hexes = [...region.hexes];
        this.hexes.forEach((h, i) => this.index.set(hexKey(h), i));
        for (const h of region.hexes) {
            for (const o of neighbours(h)) {
                if (this.index.has(hexKey(o)) || (region.onEdge.some(Boolean) && o.r < 1)) continue;
                this.index.set(hexKey(o), this.hexes.length);
                this.hexes.push(o);
            }
        }
        const xs = stone.c + stone.r / 2;
        const x = (h: Hex) => h.c + h.r / 2 - xs;
        const above = (h: Hex) => h.r > stone.r;
        // Only the outside proper is the wall's end: a hole in the region, such as a shaded cell
        // Blue may own, is a Blue stone like any other.
        const ring = this.outerRing();
        this.banned = new Uint8Array(this.hexes.length);
        this.hexes.forEach((h, i) => { if (above(h) && x(h) === 0) this.banned[i] = 1; });
        const crosses = (a: Hex, b: Hex) => above(a) && above(b) && Math.sign(x(a)) !== Math.sign(x(b));
        this.adjacent = this.hexes.map((h, i) => this.banned[i] ? [] : neighbours(h)
            .map(o => this.index.get(hexKey(o)))
            .filter((j): j is number => j !== undefined && !this.banned[j] && !crosses(h, this.hexes[j])));
        // The obvious test, which side of the line an outside cell is on, fails where the outside
        // runs slantwise under the stone: it would end on both sides. So each side is the stretch of
        // the outside followed round from where it crosses the line highest: at a cell on the line,
        // or between two neighbours either side of it.
        this.side = new Uint8Array(this.hexes.length);
        let joined = false;
        let top = 0, seeds: number[] = [];
        for (const i of ring) {
            const across = this.banned[i] ? [i] : neighbours(this.hexes[i])
                .map(o => this.index.get(hexKey(o)))
                .filter(j => j !== undefined && ring.has(j) && crosses(this.hexes[i], this.hexes[j]));
            if (!across.length || this.hexes[i].r <= top) continue;
            top = this.hexes[i].r;
            seeds = this.banned[i] ? neighbours(this.hexes[i]).map(o => this.index.get(hexKey(o))!) : [i, ...across as number[]];
        }
        for (const start of seeds) {
            if (start === undefined || !ring.has(start) || this.banned[start] || this.side[start]) continue;
            const side = x(this.hexes[start]) < 0 ? 1 : 2;
            const stack = [start];
            this.side[start] = side;
            while (stack.length) {
                for (const j of this.adjacent[stack.pop()!]) {
                    if (!ring.has(j)) continue;
                    if (this.side[j]) {
                        joined ||= this.side[j] !== side;
                        continue;
                    }
                    this.side[j] = side;
                    stack.push(j);
                }
            }
        }
        // Both sides meet below the stone: the outside does not go round it.
        if (joined) this.side.fill(0);

        this.placements = this.hexes.map(() => []);
        // Blue's templates: wherever one fits on these cells without crossing the line.
        const seen = new Set<string>();
        for (const pattern of patterns) {
            const rowZero = pattern.edge
                ? [...new Map(pattern.red.concat(pattern.carrier).filter(h => h.r === 1)
                    .flatMap(h => neighbours(h).filter(o => o.r === 0)).map(h => [hexKey(h), h])).values()]
                : [];
            for (const transform of ALL_SYMMETRIES) {
                const stones = pattern.red.map(transform);
                const carrier = pattern.carrier.map(transform);
                const edge = rowZero.map(transform);
                for (const target of this.hexes) {
                    const dc = target.c - stones[0].c, dr = target.r - stones[0].r;
                    const moved = (list: Hex[]) => list.map(h => ({ c: h.c + dc, r: h.r + dr }));
                    const all = [...moved(stones), ...moved(carrier), ...moved(edge)];
                    const sides = new Set(all.filter(above).map(h => Math.sign(x(h))));
                    if (sides.has(0) || sides.size > 1) continue;
                    const at = (list: Hex[]) => moved(list).map(h => this.index.get(hexKey(h)));
                    const placed = { stones: at(stones), carrier: at(carrier), edge: at(edge) };
                    if ([...placed.stones, ...placed.carrier, ...placed.edge].includes(undefined)) continue;
                    if (placed.carrier.some(i => i! >= this.n || this.banned[i!])) continue;
                    const id = [placed.stones, placed.carrier, placed.edge].map(l => [...l].sort()).join('|');
                    if (seen.has(id)) continue;
                    seen.add(id);
                    this.placements[placed.stones[0]!].push(placed as Placement);
                }
            }
        }
        const words = this.words = (this.n >> 5) + 1;
        this.masks = new Int32Array(this.placements.flat().length * 2 * words);
        this.placements.flat().forEach((p, k) => {
            for (const i of [...p.stones, ...p.edge]) if (i < this.n) this.masks[2 * words * k + (i >> 5)] |= 1 << (i & 31);
            for (const i of p.carrier) this.masks[2 * words * k + words + (i >> 5)] |= 1 << (i & 31);
        });
        this.pairCount = new Int32Array(this.hexes.length ** 2);
        this.pairCells = new Int32Array(2 * this.hexes.length ** 2);
    }

    /** The largest group of outside cells: the others are holes. */
    private outerRing(): Set<number> {
        let best = new Set<number>();
        const seen = new Set<number>();
        for (let start = this.n; start < this.hexes.length; start++) {
            if (seen.has(start)) continue;
            const component = new Set([start]);
            const stack = [start];
            while (stack.length) {
                for (const o of neighbours(this.hexes[stack.pop()!])) {
                    const j = this.index.get(hexKey(o));
                    if (j !== undefined && j >= this.n && !component.has(j)) {
                        component.add(j);
                        stack.push(j);
                    }
                }
            }
            component.forEach(j => seen.add(j));
            if (component.size > best.size) best = component;
        }
        return best;
    }

    private blue(s: Uint8Array, i: number) {
        return i >= this.n || s[i] === BLUE;
    }

    /** Blue's groups, over Blue's stones and the outside, joined only where the wall may go. */
    private groups(s: Uint8Array): Int32Array {
        const group = new Int32Array(this.hexes.length).fill(-1);
        for (let start = 0; start < this.hexes.length; start++) {
            if (group[start] !== -1 || this.banned[start] || !this.blue(s, start)) continue;
            group[start] = start;
            const stack = [start];
            while (stack.length) {
                const cell = stack.pop()!;
                for (const other of this.adjacent[cell]) {
                    if (group[other] === -1 && this.blue(s, other)) {
                        group[other] = start;
                        stack.push(other);
                    }
                }
            }
        }
        return group;
    }

    /**
     * Blue templates, with carriers that do not overlap, that join the outside on the stone's
     * left to the outside on its right: their carrier, or null if there are none.
     */
    chain(s: Uint8Array, maxLinks = 4): number[] | null {
        const group = this.groups(s);
        const lefts = new Set<number>(), rights = new Set<number>();
        for (let i = this.n; i < this.hexes.length; i++) {
            if (this.side[i] === 1) lefts.add(group[i]);
            if (this.side[i] === 2) rights.add(group[i]);
        }
        if ([...lefts].some(g => rights.has(g))) return [];

        const size = this.hexes.length;
        const links: Link[] = doubleLinks(this.n, size, this.pairCount, this.pairCells, (i, touching) => {
            if (s[i] !== EMPTY || this.banned[i]) return;
            for (const j of this.adjacent[i]) if (this.blue(s, j)) touching.push(group[j]);
        });
        const { words, masks } = this;
        const blue = new Int32Array(words), red = new Int32Array(words);
        for (let i = 0; i < this.n; i++) {
            if (s[i] === BLUE) blue[i >> 5] |= 1 << (i & 31);
            if (s[i] === RED) red[i >> 5] |= 1 << (i & 31);
        }
        for (let cell = 0, k = 0; cell < size; k += this.placements[cell++].length) {
            if (!this.blue(s, cell)) continue;
            this.placements[cell].forEach((p, j) => {
                // Every stone and edge cell blue, and no red cell in the carrier.
                let missing = 0;
                for (let w = 0, o = 2 * words * (k + j); w < words; w++) missing |= masks[o + w] & ~blue[w] | masks[o + words + w] & red[w];
                if (missing) return;
                if (p.edge.length && p.edge.some(i => group[i] !== group[p.edge[0]])) return;
                const groups = new Set([...p.stones, ...p.edge].map(i => group[i]));
                if (groups.size < 2) return;
                links.push({ groups: [...groups], carrier: p.carrier.filter(i => s[i] === EMPTY) });
            });
        }
        const path = linkPath(links, size, maxLinks, [...lefts], reached => [...rights].some(g => reached[g]));
        return path && path.flatMap(link => link.carrier);
    }
}
